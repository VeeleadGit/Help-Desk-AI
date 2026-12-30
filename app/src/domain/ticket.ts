import type { IDateRange, IPageRequest, IPerson, IsoDate } from './common';

export type TicketStatus =
  | 'New'
  | 'Assigned'
  | 'InProgress'
  | 'Pending'
  | 'Escalated'
  | 'Resolved'
  | 'Closed'
  | 'Merged'
  | 'Spam';
export const TICKET_STATUSES: readonly TicketStatus[] = [
  'New', 'Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Closed', 'Merged', 'Spam'
];
/** Statuses on which somebody still has to work. */
export const OPEN_STATUSES: readonly TicketStatus[] = ['New', 'Assigned', 'InProgress', 'Pending', 'Escalated'];

export type TicketPriority = 'Critical' | 'High' | 'Medium' | 'Low';
export const TICKET_PRIORITIES: readonly TicketPriority[] = ['Critical', 'High', 'Medium', 'Low'];

export type TicketType = 'Incident' | 'Request' | 'Problem' | 'Change';
export const TICKET_TYPES: readonly TicketType[] = ['Incident', 'Request', 'Problem', 'Change'];

export type SourceChannel = 'Portal' | 'Email' | 'Phone' | 'Assistant';
export const SOURCE_CHANNELS: readonly SourceChannel[] = ['Portal', 'Email', 'Phone', 'Assistant'];

export type KnowledgeDraftState = 'Pending' | 'Yes' | 'No';

export type SlaState = 'None' | 'Paused' | 'Unconfigured' | 'Breached' | 'AtRisk' | 'OnTrack';

/** One row of HD_Tickets. */
export interface ITicket {
  id: number;
  /** `HD-<id>` */
  number: string;
  /** False when creation was interrupted before number and agent were written. Staff browsers finish it. */
  isNumberStored: boolean;
  /** Item version (ETag) for safe writes. */
  etag: string;
  title: string;
  descriptionHtml: string;
  priority: TicketPriority;
  status: TicketStatus;
  type: TicketType;
  /** The person the ticket is about. */
  requester: IPerson;
  /** SharePoint's own "Created By": the only trusted owner. An agent for a ticket raised for somebody else. */
  createdBy: IPerson;
  assignedAgent?: IPerson;
  categoryId?: number;
  categoryName: string;
  subCategoryId?: number;
  subCategoryName: string;
  createdAt: IsoDate;
  modifiedAt: IsoDate;
  modifiedBy?: IPerson;
  assignedAt?: IsoDate;
  inProgressAt?: IsoDate;
  resolvedAt?: IsoDate;
  closedAt?: IsoDate;
  dueAt?: IsoDate;
  /** Target and time of the first answer by the helpdesk. */
  firstReplyDueAt?: IsoDate;
  firstReplyAt?: IsoDate;
  pendingSince?: IsoDate;
  isEscalated: boolean;
  reopenCount: number;
  resolutionHtml: string;
  satisfactionScore?: number;
  satisfactionComment: string;
  channel: SourceChannel;
  aiAnswerShown: boolean;
  aiAnswerText: string;
  /** Number of the main ticket. Display copy and queue filter only: the truth is in ITicketLink. */
  mergedIntoId?: number;
  mergedCount: number;
  knowledgeDraft?: KnowledgeDraftState;
  /** Set when an agent raised the ticket for somebody else. Display copy. */
  raisedFor?: IPerson;
  /** On a confirmation: number of the ticket the agent raised. A wish of the requester, checked before use. */
  sourceTicketNumber?: string;
  hasAttachments: boolean;
}

export interface IPublicThreadEntry {
  /** ID of the comment row; repeated writes replace instead of duplicate. */
  id: string;
  at: IsoDate;
  by: string;
  kind: 'reply' | 'status' | 'merged' | 'reopened' | 'file';
  html: string;
  isImportant?: boolean;
  isUrgent?: boolean;
}

/** What the conversation shows. Requesters receive only entries with `visibility: 'public'`. */
export interface IConversationEntry {
  id: string;
  ticketId: number;
  at: IsoDate;
  by: IPerson;
  html: string;
  visibility: 'public' | 'internal';
  kind: IPublicThreadEntry['kind'];
  isImportant: boolean;
  isUrgent: boolean;
  fromRequester: boolean;
  /** Ticket number an entry was copied from by a merge. */
  copiedFrom?: string;
  /** Written by a person who belongs neither to this ticket nor to the staff. Shown with a warning. */
  isForeign?: boolean;
  attachments: IAttachment[];
}

/** One row of HD_TicketLinks, staff only: a linked ticket mirrors its main ticket. */
export interface ITicketLink {
  id: number;
  etag: string;
  primaryTicketId: number;
  /** Undefined until the person has confirmed a ticket raised for him or her. */
  linkedTicketId?: number;
  kind: 'merge' | 'raisedFor';
  /** `raisedFor` only: the only person who may confirm. */
  expectedPerson?: IPerson;
  linkedAt: IsoDate;
  /** `merge` only: older comments were copied to the main ticket and are not shown twice. */
  copiedUntil?: IsoDate;
  /** The last status staff wrote to the linked ticket. Another status means that its owner did something. */
  mirroredStatus: TicketStatus;
  isOpen: boolean;
}

export interface IAttachment {
  fileName: string;
  /** Address on the SharePoint host; opened in a new tab. */
  url: string;
  sizeInBytes?: number;
}

/** A file chosen by the user and not uploaded yet. */
export interface IFileUpload {
  fileName: string;
  content: Blob;
}

export type TicketSortField = 'id' | 'createdAt' | 'dueAt' | 'modifiedAt' | 'priority' | 'status' | 'title';

/**
 * Every filter is optional and all must match. Stores filter on indexed columns first
 * (status, agent, requester, category, created, due, merged-into) and page by ID.
 */
export interface ITicketQuery extends IPageRequest {
  ids?: number[];
  statuses?: TicketStatus[];
  priorities?: TicketPriority[];
  types?: TicketType[];
  channels?: SourceChannel[];
  categoryId?: number;
  subCategoryId?: number;
  /** Agent's e-mail address. `null` means "no agent". */
  assignedTo?: string | null;
  /** Leaves out tickets of this agent. With `isAssigned` it is the queue "All assigned" of an agent. */
  notAssignedTo?: string;
  /** `true`: any agent. `false` is the same as `assignedTo: null`. */
  isAssigned?: boolean;
  requesterEmail?: string;
  /** Confirmations of the ticket with this number (`HD-12`). */
  sourceTicketNumber?: string;
  created?: IDateRange;
  due?: IDateRange;
  resolved?: IDateRange;
  /** Closing date, also of merged tickets. Reports need it: a ticket can be closed long after it was resolved. */
  closed?: IDateRange;
  isEscalated?: boolean;
  mergedIntoId?: number;
  /** Linked tickets are mirrors: queues and reports leave them out with `false`, the "Linked" filter uses `true`. */
  isLinked?: boolean;
  /** Finds title, requester name and ticket number. */
  text?: string;
  /** Default: newest first (`id`, descending). */
  sortBy?: TicketSortField;
  sortDescending?: boolean;
}

export interface INewTicket {
  title: string;
  descriptionHtml: string;
  priority: TicketPriority;
  type: TicketType;
  categoryId?: number;
  subCategoryId?: number;
  channel: SourceChannel;
  files?: IFileUpload[];
  aiAnswerShown?: boolean;
  aiAnswerText?: string;
  /** Session of the assistant that led to this ticket. */
  aiSessionId?: string;
  /** Staff only: the person this ticket is about. */
  raisedFor?: { email: string; name: string };
  /** Requester only: confirms a ticket that an agent raised. */
  sourceTicketNumber?: string;
}

/** Fields that the edit panel can change together. */
export interface ITicketClassification {
  priority?: TicketPriority;
  type?: TicketType;
  categoryId?: number;
  subCategoryId?: number;
}
