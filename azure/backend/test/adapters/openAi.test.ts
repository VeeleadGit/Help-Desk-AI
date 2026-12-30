import { describe, expect, it } from "vitest";
import { AzureModelCatalog } from "../../src/core/model/azureModelCatalog";
import type { ModelError } from "../../src/core/model/model";
import { OpenAiModel } from "../../src/core/model/openAiModel";
import { buildPrompt } from "../../src/core/prompt/prompt";

/** The real OpenAI SDK; only the network is replaced. */
const credential = { getToken: async (scope: string | string[]) => ({ token: `identity-token-for-${String(scope)}`, expiresOnTimestamp: Date.now() + 3_600_000 }) };
const config = { openAiEndpoint: "https://example.openai.azure.com", chatDeployment: "chat" };
const prompt = buildPrompt({ question: "vpn", history: [], categories: [], articles: [] });
const signal = new AbortController().signal;

interface Sent {
  url: string;
  authorization: string | null;
  body: Record<string, unknown>;
}
const connect = (answer: (sent: Sent) => Response): { model: OpenAiModel; sent: Sent[] } => {
  const sent: Sent[] = [];
  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request: Sent = { url: String(input instanceof Request ? input.url : input), authorization: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) as Record<string, unknown> };
    sent.push(request);
    return answer(request);
  };
  return { model: new OpenAiModel(config, credential, { fetch: fetcher }), sent };
};
const response = (fields: Record<string, unknown> = {}): Response =>
  Response.json({
    id: "r", object: "response", model: "gpt-6-luna-2026-09-22", status: "completed", error: null, incomplete_details: null,
    output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: '{"a":1}', annotations: [] }] }],
    usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 },
    ...fields,
  });
const refusal = (status: number, code = "x", headers: Record<string, string> = {}) => (): Response => Response.json({ error: { code, message: "contains the question" } }, { status, headers });

describe("model call on the wire", () => {
  it("stores nothing, uses no tools, no key, and a fixed output format", async () => {
    const { model, sent } = connect(() => response());
    expect(await model.reply(prompt, signal)).toEqual({ kind: "text", text: '{"a":1}', inputTokens: 11, outputTokens: 7 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      url: "https://example.openai.azure.com/openai/v1/responses",
      authorization: "Bearer identity-token-for-https://ai.azure.com/.default",
      body: { model: "chat", store: false, instructions: prompt.instructions, text: { format: { type: "json_schema", strict: true } } },
    });
    expect(sent[0]?.body).not.toHaveProperty("tools");
    expect(sent[0]?.body).not.toHaveProperty("user");
    await model.test(signal);
    expect(sent[1]?.body["store"]).toBe(false);
  });

  it("sends pictures after the data, in the same message", async () => {
    const { model, sent } = connect(() => response());
    await model.reply({ ...prompt, images: ["data:image/png;base64,AAAA"] }, signal);
    expect(sent[0]?.body["input"]).toEqual([
      { role: "user", content: [{ type: "input_text", text: prompt.data }, { type: "input_image", image_url: "data:image/png;base64,AAAA", detail: "high" }] },
    ]);
  });

  it("reports filter and refusal as blocked", async () => {
    expect(await connect(refusal(400, "content_filter")).model.reply(prompt, signal)).toEqual({ kind: "blocked" });
    expect(await connect(() => response({ status: "incomplete", incomplete_details: { reason: "content_filter" } })).model.reply(prompt, signal)).toEqual({ kind: "blocked" });
    expect(await connect(() => response({ output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "no" }] }] })).model.reply(prompt, signal)).toEqual({ kind: "blocked" });
  });

  it.each([
    [401, "role_missing"], [403, "role_missing"], [404, "deployment_not_found"], [410, "retired"], [429, "busy"], [500, "unavailable"],
  ])("HTTP %i is %s, after exactly one call", async (status, fault) => {
    const { model, sent } = connect(refusal(status, "x", { "retry-after": "17" }));
    const error = await model.reply(prompt, signal).catch((caught: unknown) => caught as ModelError);
    expect(error).toMatchObject({ name: "ModelError", fault, ...(status === 429 ? { retryAfterSeconds: 17 } : {}) });
    expect(sent).toHaveLength(1);
  });

  it("does not use an answer that was cut off", async () => {
    await expect(connect(() => response({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } })).model.reply(prompt, signal)).rejects.toMatchObject({ fault: "unusable" });
  });

  it("stops when the time is over", async () => {
    const abort = new AbortController();
    const { model } = connect(() => {
      abort.abort(new DOMException("over", "TimeoutError"));
      throw abort.signal.reason;
    });
    await expect(model.reply(prompt, abort.signal)).rejects.toMatchObject({ name: "TimeoutError" });
  });
});

describe("retirement date", () => {
  const id = "/subscriptions/s/resourceGroups/g/providers/Microsoft.CognitiveServices/accounts/a";
  const catalog = (status = 200): AzureModelCatalog =>
    new AzureModelCatalog({ openAiResourceId: id, chatDeployment: "chat" }, credential, (async (url: string) => {
      const body = url.includes("/deployments/chat?")
        ? { properties: { model: { name: "gpt-6-luna", version: "2026-09-22" } } }
        : { value: [{ name: "gpt-6-luna", version: "2026-01-01", deprecation: { inference: "2027-01-01T00:00:00Z" } }, { name: "gpt-6-luna", version: "2026-09-22", deprecation: { inference: "2028-03-11T00:00:00Z" } }] };
      return Response.json(body, { status });
    }) as typeof fetch);
  it("belongs to the version in use", async () => expect(await catalog().retirementDate(signal)).toBe("2028-03-11"));
  it("is unknown when Azure does not answer", async () => expect(await catalog(403).retirementDate(signal)).toBeNull());
});
