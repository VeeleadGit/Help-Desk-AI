import type { ArticleText, AskResponse, CategoryOption, HistoryTurn, Source } from "../contract";
import type { Caller } from "../core/auth/tokenValidator";
import { ModelError, type ChatModel } from "../core/model/model";
import { checkAnswer, type CheckedAnswer } from "../core/prompt/answer";
import { buildPrompt, countSuspicious, type PromptArticle } from "../core/prompt/prompt";
import type { TelemetryEvent } from "../core/telemetry";
import { CONTRACT_VERSION } from "../version";
import type { QuestionGate } from "./questionGate";

export interface AskInput {
  question: string;
  history: HistoryTurn[];
  categories: CategoryOption[];
  /** Found and read by the app with the person's own rights. Best first. */
  articles: ArticleText[];
  attachmentSummary: string | undefined;
  clientRequestId: string | undefined;
}

export const TOTAL_TIME_MS = 25_000;

/** Answers from the article text of the request and from nothing else. */
export class AskService {
  constructor(
    private readonly gate: QuestionGate,
    private readonly chat: ChatModel,
  ) {}

  ask(caller: Caller, input: AskInput, requestId: string, log: Partial<TelemetryEvent>, signal: AbortSignal): Promise<AskResponse> {
    return this.gate.run(caller, input.clientRequestId, async ({ remainingToday, replay }) => {
      log.replay = replay;
      log.history_turns = input.history.length;
      const answer = await this.answer(input, log, signal);
      return {
        ...answer,
        ...(input.attachmentSummary === undefined ? {} : { attachment_summary: input.attachmentSummary }),
        request_id: requestId,
        contract_version: CONTRACT_VERSION,
        usage: { remaining_today: remainingToday },
      };
    });
  }

  private async answer(input: AskInput, log: Partial<TelemetryEvent>, signal: AbortSignal): Promise<Answer> {
    const articles = input.articles.map<PromptArticle>(({ title, passages }, position) => ({
      ref: position + 1,
      title,
      passages: passages.map(({ heading, text }) => ({ heading: heading ?? "", content: text })),
    }));
    log.articles_found = articles.length;
    log.passages_found = articles.reduce((sum, article) => sum + article.passages.length, 0);
    log.suspicious_passages = countSuspicious(articles);

    const started = performance.now();
    const reply = await this.chat.reply(
      buildPrompt({ question: input.question, history: input.history, categories: input.categories, articles, attachedFiles: input.attachmentSummary }),
      signal,
    );
    log.model_ms = Math.round(performance.now() - started);
    if (reply.kind === "blocked") return notFound("blocked", log);
    log.input_tokens = reply.inputTokens;
    log.output_tokens = reply.outputTokens;

    const checked = checkAnswer(reply.text, new Set(articles.map((article) => article.ref)), input.categories);
    if (checked === undefined) throw new ModelError("unusable");
    if (checked.coverage === "none") return notFound("no_match", log, checked);

    const sources = checked.citedRefs.map((ref, position) => toSource(input.articles[ref - 1] as ArticleText, position + 1));
    log.sources_shown = sources.length;
    const outcome = checked.coverage === "full" ? "answered" : "partly_covered";
    log.outcome = outcome;
    return {
      status: "answered",
      outcome,
      answer: checked.answer,
      sources,
      follow_up_questions: checked.followUpQuestions,
      ...draftOf(checked),
      show_resolution_buttons: true,
    };
  }
}

type Answer = Omit<AskResponse, "request_id" | "contract_version" | "usage">;

function notFound(outcome: "no_match" | "blocked", log: Partial<TelemetryEvent>, checked?: CheckedAnswer): Answer {
  log.outcome = outcome;
  log.sources_shown = 0;
  return {
    status: "not_found",
    outcome,
    answer: "",
    sources: [],
    follow_up_questions: [],
    ...(checked === undefined ? { subject: "", description: "", category: "", subcategory: "" } : draftOf(checked)),
    show_resolution_buttons: false,
  };
}

function draftOf(checked: CheckedAnswer): Pick<AskResponse, "subject" | "description" | "category" | "subcategory" | "suggested_priority"> {
  return {
    subject: checked.subject,
    description: checked.description,
    category: checked.category,
    subcategory: checked.subcategory,
    ...(checked.priority === undefined ? {} : { suggested_priority: checked.priority }),
  };
}

function toSource(article: ArticleText, ref: number): Source {
  return {
    ref,
    title: article.title,
    url: article.url,
    source_type: "knowledge_base",
    ...(article.last_modified === undefined ? {} : { last_modified: article.last_modified }),
  };
}
