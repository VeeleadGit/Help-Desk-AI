import type { AiState } from "../../contract";

export interface StoredSettings {
  state: AiState;
  monthlyQuestionLimit: number;
  dailyQuestionsPerUser: number;
}

export interface StateStore {
  readSettings(): Promise<StoredSettings>;
  /** Applies the change to the newest values, so two administrators cannot overwrite each other's fields. */
  updateSettings(change: (current: StoredSettings) => StoredSettings): Promise<{ before: StoredSettings; after: StoredSettings }>;
}

export interface QuestionLimits {
  perUserAndDay: number;
  perMonth: number;
}

export type LimitName = "user_daily_limit" | "monthly_limit";

export type Reservation =
  | { ok: true; remainingToday: number; /** True when this request ID was counted before. */ replay: boolean }
  | { ok: false; limit: LimitName };

/** Counters per person (object ID), day and month. Rows are deleted after 40 days. */
export interface UsageStore {
  reserveQuestion(userId: string, requestId: string | undefined, limits: QuestionLimits, now: Date): Promise<Reservation>;
  /**
   * Gives the question back when no answer was possible for a reason the person did not cause. Limited per person and day,
   * because a failed question can still have cost a search.
   */
  releaseQuestion(userId: string, requestId: string | undefined, now: Date): Promise<void>;
  questionsThisMonth(now: Date): Promise<number>;
  /** Counts one call in a fixed time window. Returns the seconds to wait when the limit is reached. */
  countCall(kind: CallKind, userId: string, limit: number, windowSeconds: number, now: Date): Promise<number | undefined>;
  /** Deletes all personal counters older than the given time. Returns the number of rows. */
  purge(before: Date): Promise<number>;
}

/** Operations with their own rate limit. */
export type CallKind = "test" | "question" | "settings";

export const MONTHLY_COUNTER_USER = "all";

export function startOfNextDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function startOfNextMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}
