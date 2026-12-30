import { getBearerTokenProvider, type TokenCredential } from "@azure/identity";
import OpenAI, { APIConnectionTimeoutError, APIError, APIUserAbortError, type ClientOptions } from "openai";
import type { Config } from "../../config";
import type { ModelPrompt } from "../prompt/prompt";
import { ModelError, type ChatModel, type ModelReply } from "./model";

const TOKEN_SCOPE = "https://ai.azure.com/.default";
/** Includes the model's reasoning. It also caps the cost of one question. */
const MAX_OUTPUT_TOKENS = 5_000;

type ModelConfig = Pick<Config, "openAiEndpoint" | "chatDeployment">;

/** The customer's own model deployment. Signs in with the managed identity; there is no key. */
export class OpenAiModel implements ChatModel {
  private readonly client: OpenAI;

  constructor(
    private readonly config: ModelConfig,
    credential: TokenCredential,
    options: Pick<ClientOptions, "fetch"> = {},
  ) {
    this.client = new OpenAI({
      baseURL: `${config.openAiEndpoint}/openai/v1/`,
      apiKey: getBearerTokenProvider(credential, TOKEN_SCOPE),
      maxRetries: 0,
      timeout: 60_000,
      logLevel: "off",
      ...options,
    });
  }

  async reply(prompt: ModelPrompt, signal: AbortSignal): Promise<ModelReply> {
    try {
      const response = await this.client.responses.create(
        {
          model: this.config.chatDeployment,
          // Without this, the service keeps each answer for 30 days.
          store: false,
          instructions: prompt.instructions,
          input: [{ role: "user", content: prompt.images?.length ? withImages(prompt.data, prompt.images) : prompt.data }],
          text: { format: { type: "json_schema", name: "helpdesk_answer", strict: true, schema: prompt.schema } },
          reasoning: { effort: "low" },
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
        { signal },
      );
      const refused = response.output.some((item) => item.type === "message" && item.content.some((part) => part.type === "refusal"));
      if (refused || response.incomplete_details?.reason === "content_filter") return { kind: "blocked" };
      if (response.status !== "completed" || response.output_text === "") throw new ModelError("unusable");
      return {
        kind: "text",
        text: response.output_text,
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      };
    } catch (error) {
      if (error instanceof APIError && error.code === "content_filter") return { kind: "blocked" };
      throw translate(error, signal);
    }
  }

  async test(signal: AbortSignal): Promise<string | null> {
    try {
      const response = await this.client.responses.create(
        { model: this.config.chatDeployment, store: false, input: "Reply with OK.", reasoning: { effort: "low" }, max_output_tokens: 64 },
        { signal },
      );
      return response.model || null;
    } catch (error) {
      throw translate(error, signal);
    }
  }
}

function withImages(text: string, images: readonly string[]): OpenAI.Responses.ResponseInputContent[] {
  // "high": small text in a screenshot has to stay readable.
  return [{ type: "input_text", text }, ...images.map((address) => ({ type: "input_image" as const, image_url: address, detail: "high" as const }))];
}

function translate(error: unknown, signal: AbortSignal): Error {
  if (signal.aborted) return signal.reason instanceof Error ? signal.reason : new ModelError("unavailable", undefined, error);
  if (error instanceof ModelError) return error;
  if (error instanceof APIUserAbortError || error instanceof APIConnectionTimeoutError) return new ModelError("unavailable", undefined, error);
  if (error instanceof APIError) {
    switch (error.status) {
      case 401:
      case 403:
        return new ModelError("role_missing", undefined, error);
      case 404:
        return new ModelError("deployment_not_found", undefined, error);
      case 410:
        return new ModelError("retired", undefined, error);
      case 429: {
        const seconds = Number((error.headers as Headers | undefined)?.get("retry-after"));
        return new ModelError("busy", Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 600) : 20, error);
      }
    }
  }
  return new ModelError("unavailable", undefined, error);
}
