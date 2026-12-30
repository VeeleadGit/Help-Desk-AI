import type { ConnectionTest, TestPart, TestPartCode, TestPartName } from "../contract";
import type { Caller } from "../core/auth/tokenValidator";
import { systemClock, type Clock } from "../core/clock";
import { withDeadline } from "../core/deadline";
import { ModelError, type ChatModel, type ModelCatalog } from "../core/model/model";
import { MemoryRateLimiter } from "../core/rateLimiter";
import type { StateStore, UsageStore } from "../core/state/stores";
import { ProblemError } from "../http/problem";
import { BACKEND_VERSION, CONTRACT_VERSION } from "../version";

export interface ConnectionTestDependencies {
  usage: UsageStore;
  state: StateStore;
  chat: ChatModel;
  catalog: ModelCatalog;
  clock?: Clock;
}

type Owner = NonNullable<TestPart["fix_owner"]>;
type Finding = { result: "ok" | "failed" | "skipped"; code: TestPartCode };

const LIMIT = { calls: 10, windowSeconds: 3_600 };
const TIME_PER_PART_MS = 20_000;

const HELP: Partial<Record<TestPartCode, { owner: Owner; detail: string }>> = {
  deployment_not_found: { owner: "azure_admin", detail: "The model deployment does not exist under the configured name." },
  model_quota: { owner: "azure_admin", detail: "The model refused the call because its quota is used up. Raise the quota or wait." },
  model_retired: { owner: "azure_admin", detail: "The model version has been retired. Deploy a newer version." },
  role_assignment_missing: { owner: "azure_admin", detail: "The managed identity has no role on this resource, or the role is not active yet. This can take some minutes." },
  storage_unreachable: { owner: "azure_admin", detail: "The storage tables did not answer." },
  unknown: { owner: "azure_admin", detail: "The part did not answer as expected. Look for the request reference in Application Insights." },
};

export class ConnectionTestService {
  private readonly clock: Clock;
  /** Used only while the storage is not reachable, so that a storage fault can still be reported. */
  private readonly fallbackLimiter: MemoryRateLimiter;

  constructor(private readonly deps: ConnectionTestDependencies) {
    this.clock = deps.clock ?? systemClock;
    this.fallbackLimiter = new MemoryRateLimiter(LIMIT.calls, LIMIT.windowSeconds * 1000, this.clock);
  }

  async run(caller: Caller, requestId: string, signal: AbortSignal): Promise<ConnectionTest> {
    await this.checkLimit(caller);

    let modelVersion: string | null = null;
    const state = await this.deps.state.readSettings().then((settings) => settings.state, () => "off" as const);
    // While AI is off, only an administrator may cause cost, even the few tokens of this test.
    const testModels = state !== "off" || caller.isAdmin;
    const [chat, storage, retirement] = await Promise.all([
      testModels
        ? this.part("chat_model", caller, signal, async (own) => {
            modelVersion = await this.deps.chat.test(own);
          })
        : this.describe("chat_model", { result: "skipped", code: "not_tested" }, caller),
      this.part("storage", caller, signal, async () => {
        await this.deps.state.readSettings();
      }),
      this.deps.catalog.retirementDate(signal).catch(() => null),
    ]);

    const parts: TestPart[] = [{ part: "sign_in", result: "ok", required: true, code: "ok" }, chat, storage];
    const overall = parts.some((part) => part.result === "failed") ? "failed" : parts.some((part) => part.result !== "ok") ? "warning" : "ok";
    return {
      overall,
      request_id: requestId,
      backend_version: BACKEND_VERSION,
      contract_version: CONTRACT_VERSION,
      tested_at: this.clock().toISOString(),
      caller_is_admin: caller.isAdmin,
      chat_model_version: modelVersion,
      model_retirement_date: retirement,
      parts,
    };
  }

  private async checkLimit(caller: Caller): Promise<void> {
    let wait: number | undefined;
    try {
      wait = await this.deps.usage.countCall("test", caller.objectId, LIMIT.calls, LIMIT.windowSeconds, this.clock());
    } catch {
      wait = this.fallbackLimiter.hit(caller.objectId);
    }
    if (wait !== undefined) throw new ProblemError("rate_limited", { retryAfterSeconds: wait });
  }

  private async part(name: TestPartName, caller: Caller, signal: AbortSignal, test: (signal: AbortSignal) => Promise<void>): Promise<TestPart> {
    const started = performance.now();
    let finding: Finding = { result: "ok", code: "ok" };
    try {
      await withDeadline(TIME_PER_PART_MS, test, signal);
    } catch (error) {
      finding = { result: "failed", code: codeFor(name, error) };
    }
    return { ...this.describe(name, finding, caller), duration_ms: Math.round(performance.now() - started) };
  }

  private describe(part: TestPartName, finding: Finding, caller: Caller): TestPart {
    const help = HELP[finding.code];
    return {
      part,
      result: finding.result,
      required: true,
      code: finding.code,
      ...(help === undefined ? {} : { fix_owner: help.owner }),
      ...(help === undefined || !caller.isAdmin ? {} : { detail: help.detail }),
    };
  }
}

function codeFor(part: TestPartName, error: unknown): TestPartCode {
  if (error instanceof ModelError) {
    switch (error.fault) {
      case "busy":
        return "model_quota";
      case "retired":
        return "model_retired";
      case "deployment_not_found":
        return "deployment_not_found";
      case "role_missing":
        return "role_assignment_missing";
      default:
        return "unknown";
    }
  }
  if (part === "storage") {
    const cause = error instanceof Error ? (error.cause as { statusCode?: unknown } | undefined) : undefined;
    return cause?.statusCode === 403 || cause?.statusCode === 401 ? "role_assignment_missing" : "storage_unreachable";
  }
  return "unknown";
}
