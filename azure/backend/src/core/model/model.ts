import type { ModelPrompt } from "../prompt/prompt";

/** "unusable" = the model answered, so the call was paid for, but the answer is incomplete or malformed. */
export type ModelFault = "busy" | "unavailable" | "unusable" | "retired" | "deployment_not_found" | "role_missing";

export class ModelError extends Error {
  constructor(
    readonly fault: ModelFault,
    readonly retryAfterSeconds?: number,
    cause?: unknown,
  ) {
    super(fault, { cause });
    this.name = "ModelError";
  }
}

export type ModelReply =
  | { kind: "text"; text: string; inputTokens: number; outputTokens: number }
  /** Stopped by the content filter, or refused by the model. */
  | { kind: "blocked" };

export interface ChatModel {
  /** Exactly one call of the model, without tools and without storing anything at the model service. */
  reply(prompt: ModelPrompt, signal: AbortSignal): Promise<ModelReply>;
  /** Smallest possible call for the connection test. Returns the version that the service reports. */
  test(signal: AbortSignal): Promise<string | null>;
}

/** Reads facts about the model in use from Azure. They are for display only, so a failure returns null. */
export interface ModelCatalog {
  retirementDate(signal: AbortSignal): Promise<string | null>;
}
