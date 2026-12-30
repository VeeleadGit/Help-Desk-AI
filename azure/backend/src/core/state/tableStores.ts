import { setTimeout as delay } from "node:timers/promises";
import { odata, type TableClient, type TableEntityResult } from "@azure/data-tables";
import type { AiState } from "../../contract";
import { ProblemError } from "../../http/problem";
import {
  MONTHLY_COUNTER_USER,
  type CallKind,
  type QuestionLimits,
  type Reservation,
  type StateStore,
  type StoredSettings,
  type UsageStore,
} from "./stores";

export const STATE_TABLE = "helpdeskstate";
export const USAGE_TABLE = "helpdeskusage";

const STATES: readonly AiState[] = ["off", "admins", "everyone"];
const MAX_ATTEMPTS = 12;
const REPLAY_WINDOW_MS = 10 * 60 * 1000;
/** A repeated request ID is free only this often: once for the second step of a question, once after a lost answer. */
const FREE_REPLAYS = 2;
const MAX_RELEASES_PER_DAY = 10;
const CALL_PARTITION: Record<CallKind, string> = { test: "t", question: "s", settings: "c" };

type Values = Record<string, string | number>;

/** Read, change, write; repeated when another instance wrote in between. The change returns undefined to leave the row as it is. */
async function modify(table: TableClient, partitionKey: string, rowKey: string, change: (current: Values | undefined) => Values | undefined): Promise<Values | undefined> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const current = await readRow(table, partitionKey, rowKey);
    const next = change(current?.values);
    if (next === undefined) return current?.values;
    try {
      const entity = { partitionKey, rowKey, ...next };
      if (current === undefined) await table.createEntity(entity);
      else await table.updateEntity(entity, "Replace", { etag: current.etag });
      return next;
    } catch (error) {
      if (![404, 409, 412].includes(statusOf(error))) throw storageProblem(error);
      await delay(Math.random() * 25 * (attempt + 1));
    }
  }
  throw new ProblemError("storage_unavailable", { retryAfterSeconds: 2 });
}

async function readRow(table: TableClient, partitionKey: string, rowKey: string): Promise<{ values: Values; etag: string } | undefined> {
  try {
    const entity: TableEntityResult<Record<string, unknown>> = await table.getEntity(partitionKey, rowKey);
    const values: Values = {};
    for (const [name, value] of Object.entries(entity)) {
      if (["partitionKey", "rowKey", "etag", "timestamp"].includes(name) || name.startsWith("odata.")) continue;
      if (typeof value === "string" || typeof value === "number") values[name] = value;
    }
    return { values, etag: entity.etag };
  } catch (error) {
    if (statusOf(error) === 404 && codeOf(error) !== "TableNotFound") return undefined;
    throw storageProblem(error);
  }
}

function statusOf(error: unknown): number {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : 0;
}

function codeOf(error: unknown): unknown {
  const details = error as { code?: unknown; details?: { odataError?: { code?: unknown }; code?: unknown } } | null;
  return details?.details?.odataError?.code ?? details?.details?.code ?? details?.code;
}

function storageProblem(error: unknown): ProblemError {
  return error instanceof ProblemError ? error : new ProblemError("storage_unavailable", { cause: error, retryAfterSeconds: 10 });
}

function count(values: Values | undefined): number {
  const value = values?.["count"];
  return typeof value === "number" && value > 0 ? value : 0;
}

export class TableStateStore implements StateStore {
  constructor(
    private readonly table: TableClient,
    private readonly limits: { ceiling: number; defaultDaily: number },
  ) {}

  async readSettings(): Promise<StoredSettings> {
    return this.toSettings((await readRow(this.table, "settings", "current"))?.values);
  }

  async updateSettings(change: (current: StoredSettings) => StoredSettings): Promise<{ before: StoredSettings; after: StoredSettings }> {
    let before = this.toSettings(undefined);
    let after = before;
    await modify(this.table, "settings", "current", (values) => {
      before = this.toSettings(values);
      after = change(before);
      return { state: after.state, monthlyQuestionLimit: after.monthlyQuestionLimit, dailyQuestionsPerUser: after.dailyQuestionsPerUser };
    });
    return { before, after };
  }

  /** Unknown or missing values become the safest setting. A ceiling lowered in Azure applies at once. */
  private toSettings(values: Values | undefined): StoredSettings {
    const state = STATES.find((entry) => entry === values?.["state"]) ?? "off";
    const monthly = values?.["monthlyQuestionLimit"];
    const daily = values?.["dailyQuestionsPerUser"];
    return {
      state,
      monthlyQuestionLimit: Math.min(typeof monthly === "number" && monthly >= 0 ? monthly : this.limits.ceiling, this.limits.ceiling),
      dailyQuestionsPerUser: typeof daily === "number" && daily >= 1 && daily <= 200 ? daily : this.limits.defaultDaily,
    };
  }
}

/**
 * Partition keys start with one letter for the kind and the UTC date, so old rows are found by key range: d20261225 (questions per
 * person), m202612 (questions of everybody), q20261225 (request IDs), and one letter per operation with a rate limit.
 */
export class TableUsageStore implements UsageStore {
  constructor(private readonly table: TableClient) {}

  async reserveQuestion(userId: string, requestId: string | undefined, limits: QuestionLimits, now: Date): Promise<Reservation> {
    if (requestId !== undefined && (await this.isRepeated(userId, requestId, now))) {
      const today = count((await readRow(this.table, `d${day(now)}`, userId))?.values);
      return { ok: true, replay: true, remainingToday: Math.max(0, limits.perUserAndDay - today) };
    }
    const used = await this.increment(`d${day(now)}`, userId, limits.perUserAndDay);
    if (used === undefined) {
      await this.forget(userId, requestId, now);
      return { ok: false, limit: "user_daily_limit" };
    }
    if ((await this.increment(`m${day(now).slice(0, 6)}`, MONTHLY_COUNTER_USER, limits.perMonth)) === undefined) {
      await this.decrement(`d${day(now)}`, userId);
      await this.forget(userId, requestId, now);
      return { ok: false, limit: "monthly_limit" };
    }
    return { ok: true, replay: false, remainingToday: Math.max(0, limits.perUserAndDay - used) };
  }

  async releaseQuestion(userId: string, requestId: string | undefined, now: Date): Promise<void> {
    let released = false;
    await modify(this.table, `d${day(now)}`, userId, (values) => {
      const releases = Number(values?.["releases"] ?? 0);
      released = count(values) > 0 && releases < MAX_RELEASES_PER_DAY;
      return released ? { count: count(values) - 1, releases: releases + 1 } : undefined;
    });
    if (!released) return;
    await this.decrement(`m${day(now).slice(0, 6)}`, MONTHLY_COUNTER_USER);
    await this.forget(userId, requestId, now);
  }

  async questionsThisMonth(now: Date): Promise<number> {
    return count((await readRow(this.table, `m${day(now).slice(0, 6)}`, MONTHLY_COUNTER_USER))?.values);
  }

  async countCall(kind: CallKind, userId: string, limit: number, windowSeconds: number, now: Date): Promise<number | undefined> {
    const window = Math.floor(now.getTime() / 1000 / windowSeconds);
    const partition = `${CALL_PARTITION[kind]}${day(now)}`;
    // The window length is part of the key, because administrators and other users have different windows.
    const used = await this.increment(partition, `${userId}_${windowSeconds}_${window}`, limit);
    return used === undefined ? Math.max(1, Math.ceil((window + 1) * windowSeconds - now.getTime() / 1000)) : undefined;
  }

  async purge(before: Date): Promise<number> {
    let deleted = 0;
    try {
      for (const kind of ["d", "q", ...Object.values(CALL_PARTITION)]) {
        const rows = this.table.listEntities({
          queryOptions: { filter: odata`PartitionKey ge ${kind} and PartitionKey lt ${`${kind}${day(before)}`}`, select: ["PartitionKey", "RowKey"] },
        });
        for await (const row of rows) {
          await this.table.deleteEntity(row.partitionKey ?? "", row.rowKey ?? "", { etag: "*" }).catch((error: unknown) => {
            if (statusOf(error) !== 404) throw error;
          });
          deleted += 1;
        }
      }
    } catch (error) {
      throw storageProblem(error);
    }
    return deleted;
  }

  private isFreeReplay(values: Values | undefined, now: Date): boolean {
    const firstAt = Number(values?.["firstAt"]);
    return Number.isFinite(firstAt) && now.getTime() - firstAt < REPLAY_WINDOW_MS && Number(values?.["repeats"] ?? 0) < FREE_REPLAYS;
  }

  private async isRepeated(userId: string, requestId: string, now: Date): Promise<boolean> {
    let repeated = false;
    await modify(this.table, `q${day(now)}`, `${userId}_${requestId}`, (values) => {
      repeated = this.isFreeReplay(values, now);
      return repeated ? { firstAt: Number(values?.["firstAt"]), repeats: Number(values?.["repeats"] ?? 0) + 1 } : { firstAt: now.getTime(), repeats: 0 };
    });
    return repeated;
  }

  private async forget(userId: string, requestId: string | undefined, now: Date): Promise<void> {
    if (requestId === undefined) return;
    await this.table.deleteEntity(`q${day(now)}`, `${userId}_${requestId}`, { etag: "*" }).catch((error: unknown) => {
      if (statusOf(error) !== 404) throw storageProblem(error);
    });
  }

  /** Returns the new number, or undefined when the limit was already reached. */
  private async increment(partition: string, row: string, limit: number): Promise<number | undefined> {
    let used: number | undefined;
    await modify(this.table, partition, row, (values) => {
      used = count(values) < limit ? count(values) + 1 : undefined;
      return used === undefined ? undefined : { ...values, count: used };
    });
    return used;
  }

  private async decrement(partition: string, row: string): Promise<void> {
    await modify(this.table, partition, row, (values) => (count(values) === 0 ? undefined : { ...values, count: count(values) - 1 }));
  }
}

function day(now: Date): string {
  return now.toISOString().slice(0, 10).replaceAll("-", "");
}
