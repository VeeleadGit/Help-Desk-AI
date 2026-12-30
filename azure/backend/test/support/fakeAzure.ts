import type { ChatModel, ModelReply } from "../../src/core/model/model";
import type { ModelPrompt } from "../../src/core/prompt/prompt";

export interface PromptData {
  question: string;
  earlier_turns: { question: string; answer: string }[];
  articles: { number: number; title: string; passages: { heading: string; text: string }[] }[];
}

export class FakeModel implements ChatModel {
  readonly prompts: ModelPrompt[] = [];
  testCalls = 0;
  chatError: Error | undefined;
  slowMs = 0;
  /** Answer of the first step: words for the search and, with files, what they show. */
  prepared: ModelReply | Record<string, unknown> = { search_words: ["VPN client", "password"], summary: "" };
  respond: (data: PromptData) => ModelReply | Record<string, unknown> = (data) => ({
    coverage: "full",
    answer: `Do this. [${data.articles[0]?.number ?? 1}]`,
    follow_up_questions: ["What next?"],
    subject: "Something is broken",
    description: "It stopped working.",
    category: "Network",
    subcategory: "VPN",
    priority: "Medium",
  });

  async reply(prompt: ModelPrompt, signal: AbortSignal): Promise<ModelReply> {
    this.prompts.push(prompt);
    if (this.slowMs > 0) await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, this.slowMs);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      });
    });
    if (this.chatError) throw this.chatError;
    const answer = "search_words" in (prompt.schema["properties"] as object) ? this.prepared : this.respond(JSON.parse(prompt.data) as PromptData);
    return "kind" in answer ? (answer as ModelReply) : { kind: "text", text: JSON.stringify(answer), inputTokens: 100, outputTokens: 20 };
  }
  async test(): Promise<string> {
    this.testCalls += 1;
    if (this.chatError) throw this.chatError;
    return "gpt-6-luna-2026-09-22";
  }
  get costlyCalls(): number {
    return this.prompts.length + this.testCalls;
  }
}
