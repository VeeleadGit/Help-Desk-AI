import type { ArticleText, HistoryTurn, SettingsUpdate } from "../contract";
import { type Attachment, ATTACHMENT_LIMITS, hasClaimedType, isAttachmentType } from "../core/attachments";
import type { AskInput } from "../services/ask";
import type { PrepareInput } from "../services/prepare";
import { ProblemError } from "./problem";

export const MAX_BODY_BYTES = 128 * 1024;
/** A question with the text of its articles. */
export const MAX_ASK_BODY_BYTES = 256 * 1024;
/** Attached files travel as base64, which is a third longer. Without them, a question keeps the first limit. */
export const MAX_PREPARE_BODY_BYTES = MAX_BODY_BYTES + Math.ceil(ATTACHMENT_LIMITS.allBytes / 3) * 4 + 4 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITS = { question: 2_000, minQuestion: 3, answer: 1_500, history: 5, categories: 50, name: 100, allNames: 20_000, clientVersion: 20, articles: 8, passages: 20, title: 300, url: 2_000, heading: 300, passage: 4_000, allPassages: 40_000, summary: 1_500 };

interface BodySource {
  headers: { get(name: string): string | null };
  body: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | null;
}

/** Reads a JSON object and stops at the size limit, whatever Content-Length says. */
export async function readJsonObject(request: BodySource, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get("content-type") ?? "")) throw new ProblemError("invalid_request");
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new ProblemError("request_too_large");
  const parts: Uint8Array[] = [];
  let size = 0;
  if (request.body !== null) {
    for await (const part of request.body as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > maxBytes) throw new ProblemError("request_too_large");
      parts.push(part);
    }
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // Answered below. The parser's message could repeat the text of the request.
  }
  throw new ProblemError("invalid_request");
}

/** Checks each known field. Unknown fields are ignored: never used, logged or sent back. */
export function readPrepareInput(body: Record<string, unknown>): PrepareInput {
  const { attachments: files, ...rest } = body;
  if (Buffer.byteLength(JSON.stringify(rest)) > MAX_BODY_BYTES) throw new ProblemError("request_too_large");
  const clientRequestId = optionalUuid(body["client_request_id"]);
  if (clientRequestId === undefined) throw new ProblemError("invalid_request");
  return { ...readQuestion(body), attachments: readAttachments(files), clientRequestId };
}

/** `sharePointOrigin`: a source of an answer can only be a file of the organisation's own SharePoint. */
export function readAskInput(body: Record<string, unknown>, sharePointOrigin: string): AskInput {
  const categories = list(body["categories"], LIMITS.categories).map((entry) => {
    const category = object(entry);
    return { name: string(category["name"], LIMITS.name), subcategories: list(category["subcategories"], LIMITS.categories).map((name) => string(name, LIMITS.name)) };
  });
  const letters = categories.reduce((sum, category) => sum + category.name.length + category.subcategories.join("").length, 0);
  if (letters > LIMITS.allNames) throw new ProblemError("invalid_request");
  optionalUuid(body["session_id"]);
  return {
    ...readQuestion(body),
    categories,
    articles: readArticles(body["articles"], sharePointOrigin),
    attachmentSummary: body["attachment_summary"] === undefined ? undefined : string(body["attachment_summary"], LIMITS.summary),
    clientRequestId: optionalUuid(body["client_request_id"]),
  };
}

function readQuestion(body: Record<string, unknown>): { question: string; history: HistoryTurn[] } {
  const question = body["question"];
  if (typeof question !== "string") throw new ProblemError("invalid_request");
  const trimmed = question.trim();
  if (trimmed.length < LIMITS.minQuestion) throw new ProblemError("question_too_short");
  if (question.length > LIMITS.question) throw new ProblemError("question_too_long");
  if (body["client_version"] !== undefined) string(body["client_version"], LIMITS.clientVersion);
  const history = list(body["conversation_history"], LIMITS.history).map((entry) => {
    const turn = object(entry);
    return { question: string(turn["question"], LIMITS.question), answer: string(turn["answer"], LIMITS.answer) };
  });
  return { question: trimmed, history };
}

function readArticles(value: unknown, sharePointOrigin: string): ArticleText[] {
  let letters = 0;
  const articles = filledList(value, LIMITS.articles).map<ArticleText>((entry) => {
    const article = object(entry);
    const modified = article["last_modified"];
    if (modified !== undefined && (typeof modified !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]{5,12}(?:Z|[+-]\d{2}:\d{2})$/.test(modified))) throw new ProblemError("invalid_request");
    return {
      title: filled(article["title"], LIMITS.title),
      url: address(article["url"], sharePointOrigin),
      ...(modified === undefined ? {} : { last_modified: modified }),
      passages: filledList(article["passages"], LIMITS.passages).map((item) => {
        const passage = object(item);
        const text = filled(passage["text"], LIMITS.passage);
        letters += text.length;
        return { ...(passage["heading"] === undefined ? {} : { heading: string(passage["heading"], LIMITS.heading) }), text };
      }),
    };
  });
  if (letters > LIMITS.allPassages) throw new ProblemError("request_too_large");
  return articles;
}

function address(value: unknown, origin: string): string {
  const text = string(value, LIMITS.url);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new ProblemError("invalid_request");
  }
  if (url.origin !== origin || url.username !== "" || url.password !== "") throw new ProblemError("invalid_request");
  return url.href;
}

function readAttachments(value: unknown): Attachment[] {
  let size = 0;
  return list(value, ATTACHMENT_LIMITS.files).map((entry) => {
    const file = object(entry);
    const type = file["media_type"];
    const name = string(file["name"], ATTACHMENT_LIMITS.name);
    if (!isAttachmentType(type)) throw new ProblemError("invalid_request");
    const data = string(file["data"], Math.ceil(ATTACHMENT_LIMITS.fileBytes / 3) * 4);
    if (data === "" || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new ProblemError("invalid_request");
    const attachment = { name, type, content: Buffer.from(data, "base64") };
    size += attachment.content.length;
    if (size > ATTACHMENT_LIMITS.allBytes) throw new ProblemError("request_too_large");
    if (!hasClaimedType(attachment)) throw new ProblemError("invalid_request");
    return attachment;
  });
}

export function readSettingsUpdate(body: Record<string, unknown>): SettingsUpdate {
  const change: SettingsUpdate = {};
  const { state, monthly_question_limit: monthly, daily_questions_per_user: daily } = body;
  if (state !== undefined) {
    if (state !== "off" && state !== "admins" && state !== "everyone") throw new ProblemError("invalid_request");
    change.state = state;
  }
  if (monthly !== undefined) {
    if (typeof monthly !== "number" || !Number.isSafeInteger(monthly) || monthly < 0) throw new ProblemError("invalid_request");
    change.monthly_question_limit = monthly;
  }
  if (daily !== undefined) {
    if (typeof daily !== "number" || !Number.isInteger(daily) || daily < 1 || daily > 200) throw new ProblemError("invalid_request");
    change.daily_questions_per_user = daily;
  }
  if (Object.keys(change).length === 0) throw new ProblemError("invalid_request");
  return change;
}

function list(value: unknown, max: number): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) throw new ProblemError("invalid_request");
  return value;
}

function filledList(value: unknown, max: number): unknown[] {
  const entries = list(value, max);
  if (entries.length === 0) throw new ProblemError("invalid_request");
  return entries;
}

function filled(value: unknown, max: number): string {
  const text = string(value, max).trim();
  if (text === "") throw new ProblemError("invalid_request");
  return text;
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ProblemError("invalid_request");
  return value as Record<string, unknown>;
}

function string(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max) throw new ProblemError("invalid_request");
  return value;
}

function optionalUuid(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !UUID.test(value)) throw new ProblemError("invalid_request");
  return value.toLowerCase();
}
