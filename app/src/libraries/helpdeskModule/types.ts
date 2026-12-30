/**
 * What a separate chatbot can use. The chatbot copies this file, or imports the types from the installed library.
 * Values with a fixed list (`status`, `priority`, `ticketType`) are codes in English; `...Text` holds the translated text.
 */
import type { TicketPriority, TicketStatus } from '../../domain';

export interface IHelpdeskModuleOptions {
  /** Site that holds the helpdesk lists. Empty = the site of the current page. */
  dataSiteUrl?: string;
  /** Address of the page with the helpdesk web part. Links in messages lead there. Empty = the data site. */
  helpdeskPageUrl?: string;
}

/** A file as Base64 text, with or without `data:...;base64,` in front. */
export interface IInlineFile {
  name: string;
  base64: string;
  contentType?: string;
}

export interface ICreateRequestInput {
  /** Short summary, up to 200 characters. */
  title: string;
  /** Plain text. */
  description?: string;
  /** Name of a category. The field has the name of the earlier helpdesk. */
  department?: string;
  subCategory?: string;
  /** Default: Incident. */
  ticketType?: string;
  /** Default: Medium. */
  priority?: string;
  attachments?: IInlineFile | IInlineFile[];
}

export interface ICreateRequestResult {
  referenceNumber: string;
  status: TicketStatus;
  statusText: string;
  submittedDate: string;
  nextStage?: string;
  attachmentsUploaded?: number;
  /** The ticket exists, but some files could not be added. */
  attachmentWarning?: string;
}

export interface IRequestFilter {
  /** `HD-12` or `12` */
  ticketId?: string;
  /** Day in the time zone of the browser: `2026-12-24` */
  dateRaised?: string;
  subject?: string;
  description?: string;
  /** Code or translated text of a status. */
  status?: string;
}

export interface IRequestSummary {
  referenceNumber: string;
  title: string;
  status: TicketStatus;
  statusText: string;
  statusColor: 'green' | 'amber' | 'red' | 'grey';
  submittedDate: string;
  lastUpdated: string;
  /** Name of the agent. */
  currentApprover?: string;
  progressPercent: number;
  priority: TicketPriority;
  /** Due state as text. */
  slaStatus: string;
  summaryLine: string;
  requesterName?: string;
}

export interface IMyRequests {
  /** Last changed first. */
  items: IRequestSummary[];
  /** Filters that were used. Missing when none was passed. */
  appliedFilters?: (keyof IRequestFilter)[];
  /** False when the person has more tickets than were read (500). */
  isComplete: boolean;
}

export type StepState = 'done' | 'current' | 'pending' | 'skipped' | 'rejected';

export interface IRequestStep {
  step: string;
  state: StepState;
  meta?: { by?: string; date?: string; reason?: string };
}

export interface IRequestDetail {
  referenceNumber: string;
  title: string;
  status: TicketStatus;
  fields: { label: string; value: string }[];
  timeline: IRequestStep[];
  /** Public replies as plain text, oldest first. Never internal notes. */
  comments: { author: string; text: string; date: string }[];
  attachments: { name: string; url: string; size?: number }[];
}

export interface IAnswerTurn {
  question: string;
  answer: string;
}

export interface IAnswer {
  /** Plain text. `[1]` points to the citation with `ref` 1. */
  answer: string;
  citations: { ref: number; docId: string; title: string; url?: string }[];
  /** Always missing: only the person knows whether the problem is solved. Kept from the earlier library. */
  resolved?: boolean;
  /**
   * `ai`: from the assistant in the customer's Azure. `search`: titles of matching articles, because AI is off, failed, or found
   * nothing. `notice_needed`: the same, and the person can use AI after reading the AI notice once in the helpdesk.
   */
  origin: 'ai' | 'search' | 'notice_needed';
}

export interface IFieldOptions {
  items: { value: string }[];
}

export interface IHelpdeskModule {
  /** Creates a ticket for the signed-in person. Throws before anything is stored when a value is wrong. */
  createRequest(input: ICreateRequestInput): Promise<ICreateRequestResult>;
  getMyRequests(filter?: IRequestFilter): Promise<IMyRequests>;
  getRequestDetail(referenceNumber: string): Promise<IRequestDetail>;
  getAIAnswer(question: string, history?: IAnswerTurn[]): Promise<IAnswer>;
  /** Choices for a form. `subCategory` needs `dependsOn.department`. */
  getFieldOptions(field: string, dependsOn?: { department?: string }): Promise<IFieldOptions>;
  /** Is this a ticket of the signed-in person? */
  ownsReference(referenceNumber: string): Promise<boolean>;
}
