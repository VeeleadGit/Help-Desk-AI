import type { IAiPause, IArticle, IsoDate } from '../../domain';
import type { AppHelpTopic } from '../../rules';
import type { ProcessingArea } from '../AiConnection';
import type { IAssistantFile } from '../attachments';
import type { AskResponse as ContractResponse } from '../contract';
import type { AiProblem } from '../errors';

/** Why the assistant only searches. None of these is an error for the user. */
export type SearchReason = 'none' | 'invalid' | 'off' | 'admins' | 'paused' | 'declined' | 'unreadable';

export type AssistantAccess =
  | { mode: 'loading' }
  | { mode: 'ai' }
  | { mode: 'search'; reason: SearchReason; pause?: IAiPause; problem?: AiProblem };

/** What the notice says. A change of one of these facts gives a new version, and everybody sees the notice again. */
export interface INotice {
  version: string;
  area: ProcessingArea;
  storesQuestions: boolean;
  storeDays: number;
  /** Files can be attached, so the notice has to speak of them. */
  takesFiles: boolean;
}

export type Rating = 'solved' | 'not_helpful' | 'reported';
export type NotHelpfulReason = 'wrong' | 'outdated' | 'other_question' | 'source' | 'other';
export const NOT_HELPFUL_REASONS: readonly NotHelpfulReason[] = ['wrong', 'outdated', 'other_question', 'source', 'other'];

export interface ISourceView {
  ref: number;
  title: string;
  /** Missing when the address is not an `https` address on the own SharePoint host. */
  url?: string;
  /** Opens the article in the app: SharePoint downloads an HTML file instead of showing it. */
  articleKey?: string;
  lastModified?: IsoDate;
}

export interface IFailure {
  problem: AiProblem;
  reference?: string;
  /** Time after which another try makes sense. */
  retryAt?: IsoDate;
  claims?: string;
}

/** With what the attached files show, which comes from the first of the two calls. */
type AskResponse = ContractResponse & { attachment_summary?: string };

/** `undefined` articles = the search itself failed. `help`: the question is about this app, which answers it by itself. */
export type TurnResult =
  | { kind: 'answer'; response: AskResponse; sources: ISourceView[]; isPartial: boolean; rating?: Rating; reason?: NotHelpfulReason }
  | { kind: 'not_found' | 'blocked'; response: AskResponse; help?: AppHelpTopic }
  | { kind: 'failed'; failure: IFailure; articles?: IArticle[] }
  | { kind: 'search'; articles?: IArticle[]; help?: AppHelpTopic };

export interface ITurn {
  id: string;
  question: string;
  /** Repeated for the same question, so that it is not counted twice. */
  requestId: string;
  /** Empty when the question never went to the AI. */
  sessionId: string;
  files?: IAssistantFile[];
  result: TurnResult;
}

export interface IAssistantState {
  isOpen: boolean;
  access: AssistantAccess;
  notice?: INotice;
  /** The user has not confirmed this version of the notice. */
  isNoticeNeeded: boolean;
  turns: ITurn[];
  working?: { question: string; files?: IAssistantFile[]; isSlow: boolean; usesAi: boolean };
  /** Text in the question field. Kept when the panel closes. */
  text: string;
  /** Files beside the question field, ready to be sent. */
  files: IAssistantFile[];
  /** The connected backend can read files. */
  canAttach: boolean;
  /** The conversation came back after a sign-in page. */
  isRestored: boolean;
  /** Files do not survive a sign-in page: they are kept in this page only. */
  hasLostFiles?: boolean;
  /** For screen readers: said once per change. */
  announcement: 'none' | 'working' | 'ready' | 'failed' | 'cancelled';
}
