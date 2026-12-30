import type { Config } from "../config";
import type { Settings, SettingsUpdate } from "../contract";
import { systemClock, type Clock } from "../core/clock";
import { startOfNextMonth, type StateStore, type StoredSettings, type UsageStore } from "../core/state/stores";
import type { Telemetry } from "../core/telemetry";
import { ProblemError } from "../http/problem";

export class SettingsService {
  constructor(
    private readonly config: Pick<Config, "monthlyQuestionCeiling">,
    private readonly state: StateStore,
    private readonly usage: UsageStore,
    private readonly telemetry: Telemetry,
    private readonly clock: Clock = systemClock,
  ) {}

  async read(): Promise<Settings> {
    return this.describe(await this.state.readSettings());
  }

  async update(change: SettingsUpdate, requestId: string): Promise<Settings> {
    if (change.monthly_question_limit !== undefined && change.monthly_question_limit > this.config.monthlyQuestionCeiling) {
      throw new ProblemError("limit_above_ceiling");
    }
    const { before, after } = await this.state.updateSettings((current) => ({
      state: change.state ?? current.state,
      monthlyQuestionLimit: change.monthly_question_limit ?? current.monthlyQuestionLimit,
      dailyQuestionsPerUser: change.daily_questions_per_user ?? current.dailyQuestionsPerUser,
    }));
    this.telemetry.write({
      event: "settings_changed",
      request_id: requestId,
      old_state: before.state,
      new_state: after.state,
      old_monthly_limit: before.monthlyQuestionLimit,
      new_monthly_limit: after.monthlyQuestionLimit,
      old_daily_limit: before.dailyQuestionsPerUser,
      new_daily_limit: after.dailyQuestionsPerUser,
    });
    return this.describe(after);
  }

  private async describe(settings: StoredSettings): Promise<Settings> {
    const now = this.clock();
    return {
      state: settings.state,
      monthly_questions_used: await this.usage.questionsThisMonth(now),
      monthly_question_limit: settings.monthlyQuestionLimit,
      monthly_question_ceiling: this.config.monthlyQuestionCeiling,
      daily_questions_per_user: settings.dailyQuestionsPerUser,
      period_ends_at: startOfNextMonth(now).toISOString(),
    };
  }
}
