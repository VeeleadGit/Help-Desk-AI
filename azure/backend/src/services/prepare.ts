import type { HistoryTurn, PrepareResponse } from "../contract";
import type { Attachment } from "../core/attachments";
import type { Caller } from "../core/auth/tokenValidator";
import { ModelError, type ChatModel } from "../core/model/model";
import { buildPreparePrompt, checkPreparation } from "../core/prompt/prepare";
import type { TelemetryEvent } from "../core/telemetry";
import { CONTRACT_VERSION } from "../version";
import type { QuestionGate } from "./questionGate";

export interface PrepareInput {
  question: string;
  history: HistoryTurn[];
  attachments: Attachment[];
  clientRequestId: string;
}

export const PREPARE_TIME_MS = 25_000;

/** Reads the files of a question and turns the question into words for the search in SharePoint. */
export class PrepareService {
  constructor(
    private readonly gate: QuestionGate,
    private readonly chat: ChatModel,
  ) {}

  prepare(caller: Caller, input: PrepareInput, requestId: string, log: Partial<TelemetryEvent>, signal: AbortSignal): Promise<PrepareResponse> {
    return this.gate.run(caller, input.clientRequestId, async ({ remainingToday, replay }) => {
      log.replay = replay;
      if (input.attachments.length > 0) log.attachments = input.attachments.length;
      const started = performance.now();
      const reply = await this.chat.reply(await buildPreparePrompt(input), signal);
      log.model_ms = Math.round(performance.now() - started);
      const base = { request_id: requestId, contract_version: CONTRACT_VERSION, usage: { remaining_today: remainingToday } };
      if (reply.kind === "blocked") {
        log.outcome = "blocked";
        return { outcome: "blocked", search_words: [], ...(input.attachments.length > 0 ? { attachment_summary: "" } : {}), ...base };
      }
      log.input_tokens = reply.inputTokens;
      log.output_tokens = reply.outputTokens;
      const preparation = checkPreparation(reply.text);
      if (preparation === undefined) throw new ModelError("unusable");
      log.outcome = "ready";
      log.search_words = preparation.searchWords.length;
      return { outcome: "ready", search_words: preparation.searchWords, ...(input.attachments.length > 0 ? { attachment_summary: preparation.summary } : {}), ...base };
    });
  }
}
