import type { ICategory, ISubCategory } from '../domain';
import type { SentAttachment } from './attachments';
import type { ArticleText, AskRequest, PrepareRequest } from './contract';

/** Limits of the API contract, sections PrepareRequest and AskRequest. */
export const ASK_LIMITS = {
  minQuestion: 3, maxQuestion: 2000, turns: 5, answer: 1500, categories: 50, subCategories: 50, name: 100, allNames: 20000, bodyBytes: 256 * 1024
};

export interface IPreviousTurn {
  question: string;
  answer: string;
}

export interface IAskInput {
  question: string;
  /** Answered turns, oldest first. */
  history: IPreviousTurn[];
  categories: ICategory[];
  subCategories: ISubCategory[];
  sessionId: string;
  requestId: string;
  appVersion: string;
  attachments?: SentAttachment[];
}

const historyOf = ({ history }: IAskInput): AskRequest['conversation_history'] => history.slice(-ASK_LIMITS.turns).map(turn => ({
  question: turn.question.slice(0, ASK_LIMITS.maxQuestion), answer: shorten(turn.answer, ASK_LIMITS.answer)
}));

/** The first call. Only this one carries the files; they have a limit of their own. */
export function buildPrepareRequest(input: IAskInput): PrepareRequest {
  return {
    question: input.question.trim().slice(0, ASK_LIMITS.maxQuestion),
    conversation_history: historyOf(input),
    client_request_id: input.requestId,
    client_version: input.appVersion.slice(0, 20),
    ...(input.attachments?.length ? { attachments: input.attachments } : {})
  };
}

/** The second call: always fits the contract. Trimmed in this order: oldest turns, the sub-categories, the last articles. */
export function buildAskRequest(input: IAskInput, articles: ArticleText[], attachmentSummary?: string): AskRequest {
  const request: AskRequest = {
    question: input.question.trim().slice(0, ASK_LIMITS.maxQuestion),
    conversation_history: historyOf(input),
    categories: listCategories(input.categories, input.subCategories),
    articles: articles.slice(),
    session_id: input.sessionId,
    client_request_id: input.requestId,
    client_version: input.appVersion.slice(0, 20),
    ...(attachmentSummary ? { attachment_summary: attachmentSummary } : {})
  };
  while (sizeOf(request) > ASK_LIMITS.bodyBytes && request.conversation_history.length > 0) {
    request.conversation_history.shift();
  }
  if (sizeOf(request) > ASK_LIMITS.bodyBytes) {
    request.categories = withoutSubCategories(request.categories);
  }
  while (sizeOf(request) > ASK_LIMITS.bodyBytes && request.articles.length > 1) {
    request.articles.pop();
  }
  return request;
}

function listCategories(categories: ICategory[], subCategories: ISubCategory[]): AskRequest['categories'] {
  const isUsable = (item: { name: string; isActive: boolean }): boolean => {
    const length = item.name.trim().length;
    return item.isActive && length > 0 && length <= ASK_LIMITS.name;
  };
  const list = categories.filter(isUsable).slice(0, ASK_LIMITS.categories).map(category => ({
    name: category.name.trim(),
    subcategories: subCategories.filter(item => item.categoryId === category.id && isUsable(item))
      .slice(0, ASK_LIMITS.subCategories).map(item => item.name.trim())
  }));
  const letters = list.reduce((sum, item) => sum + item.name.length + item.subcategories.join('').length, 0);
  return letters > ASK_LIMITS.allNames ? withoutSubCategories(list) : list;
}

function withoutSubCategories(list: AskRequest['categories']): AskRequest['categories'] {
  return list.map(({ name }) => ({ name, subcategories: [] }));
}

/** Ends at a word and shows that something is missing. */
export function shorten(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.8 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
}

function sizeOf(request: AskRequest): number {
  return new TextEncoder().encode(JSON.stringify(request)).length;
}

export type QuestionProblem = 'too_short' | 'too_long';

export function checkQuestion(text: string): QuestionProblem | undefined {
  const { length } = text.trim();
  return length < ASK_LIMITS.minQuestion ? 'too_short' : length > ASK_LIMITS.maxQuestion ? 'too_long' : undefined;
}

export function newGuid(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
