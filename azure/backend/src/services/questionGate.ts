import type { Caller } from "../core/auth/tokenValidator";
import { systemClock, type Clock } from "../core/clock";
import { ModelError } from "../core/model/model";
import { startOfNextDay, startOfNextMonth, type LimitName, type StateStore, type UsageStore } from "../core/state/stores";
import { ProblemError, type ProblemCode } from "../http/problem";
import { translateFault } from "./faults";

/** Codes that return the question to the person's limit: nothing useful happened, and the person did not cause it. */
const NOT_CHARGED: readonly ProblemCode[] = ["model_busy", "model_retired"];
/** Model calls of one person, prepare and ask together. Also stops a client that repeats one request ID without end. */
const CALLS = { limit: 40, windowSeconds: 600 };

export interface Counted {
  remainingToday: number;
  replay: boolean;
}

/** Everything that must be right before a question may cost money: state of the assistant, rate and question limits. */
export class QuestionGate {
  constructor(
    private readonly state: StateStore,
    private readonly usage: UsageStore,
    private readonly clock: Clock = systemClock,
  ) {}

  /** Counts the question, runs the work, and gives the question back when a fault of ours made it useless. */
  async run<T>(caller: Caller, clientRequestId: string | undefined, work: (counted: Counted) => Promise<T>): Promise<T> {
    const now = this.clock();
    const settings = await this.state.readSettings();
    if (settings.state === "off") throw new ProblemError("ai_off");
    if (settings.state === "admins" && !caller.isAdmin) throw new ProblemError("ai_admins_only");

    const wait = await this.usage.countCall("question", caller.objectId, CALLS.limit, CALLS.windowSeconds, now);
    if (wait !== undefined) throw new ProblemError("rate_limited", { retryAfterSeconds: wait });

    const limits = { perUserAndDay: settings.dailyQuestionsPerUser, perMonth: settings.monthlyQuestionLimit };
    // From here on a call can cost money, so the question is counted first.
    const reservation = await this.usage.reserveQuestion(caller.objectId, clientRequestId, limits, now);
    if (!reservation.ok) throw limitProblem(reservation.limit, now);

    try {
      return await work(reservation);
    } catch (error) {
      const translated = translateFault(error);
      const charged = !(translated instanceof ProblemError) || (!NOT_CHARGED.includes(translated.code) && !(error instanceof ModelError && error.fault !== "unusable"));
      // Also in the second step: the first one counted the same question. The number of returned questions per day is limited.
      if (!charged) await this.usage.releaseQuestion(caller.objectId, clientRequestId, now).catch(() => undefined);
      throw translated;
    }
  }
}

function limitProblem(limit: LimitName, now: Date): ProblemError {
  const end = limit === "user_daily_limit" ? startOfNextDay(now) : startOfNextMonth(now);
  return new ProblemError(limit, { retryAfterSeconds: Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 1000)) });
}
