/**
 * Types used by the business rules. The names and shapes match `src/domain`, so objects from there can be passed in
 * directly, but nothing is imported: this folder has to work on its own (see README.md).
 */

export type TicketStatus =
  | 'New' | 'Assigned' | 'InProgress' | 'Pending' | 'Escalated' | 'Resolved' | 'Closed' | 'Merged' | 'Spam';
export type TicketPriority = 'Critical' | 'High' | 'Medium' | 'Low';
export type Role = 'requester' | 'agent' | 'supervisor';
export type SlaState = 'None' | 'Paused' | 'Unconfigured' | 'Breached' | 'AtRisk' | 'OnTrack';

export interface IRulePerson {
  /** User ID on the data site; 0 when only the e-mail address is known. */
  id: number;
  name: string;
  email: string;
}

/** The person who does something, in the role he or she is using at that moment. */
export interface IActor extends IRulePerson {
  role: Role;
}

/**
 * The part of a ticket the rules need. Dates are ISO 8601 text in UTC.
 * `requester` must come from a user column (Created By or Requester), never from the text column RequesterEmail,
 * which the requester can change.
 */
export interface IRuleTicket {
  id: number;
  number: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  requester: IRulePerson;
  assignedAgent?: IRulePerson;
  categoryName: string;
  subCategoryName: string;
  createdAt: string;
  modifiedAt: string;
  assignedAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  dueAt?: string;
  /** Target and time of the first answer by the helpdesk. */
  firstReplyDueAt?: string;
  firstReplyAt?: string;
  pendingSince?: string;
  isEscalated: boolean;
  reopenCount: number;
  /** Set on a linked ticket: the ID of the main ticket (see links.ts). */
  mergedIntoId?: number;
  /**
   * Number of tickets linked to this one. For decisions (spam, merge) fill it from HD_TicketLinks: the column on the
   * ticket can be changed by the requester.
   */
  mergedCount: number;
  satisfactionScore?: number;
}

/** Why a rule says no. Screens translate the code into a sentence; the code itself is never shown. */
export type RuleReason =
  | 'role'
  | 'notOwnTicket'
  | 'transition'
  | 'useMerge'
  | 'useEscalate'
  | 'useReopen'
  | 'useUnassign'
  | 'linkedTicket'
  | 'hasLinkedTickets'
  | 'agentRequired'
  | 'sameAgent'
  | 'categoryRequired'
  | 'subCategoryRequired'
  | 'resolutionRequired'
  | 'reopenWindowExpired'
  | 'escalationNotAllowed'
  | 'alreadyEscalated'
  | 'mergeDisabled'
  | 'mergeTooFewTickets'
  | 'mergeReasonTooShort'
  | 'mergeGroupFull'
  | 'mergeResolved'
  | 'mergeFinished'
  | 'mergeAlreadyLinked'
  | 'mergeSpam'
  | 'scoreInvalid'
  | 'notResolved'
  | 'notPending'
  | 'tooEarly'
  | 'answered'
  | 'rejectionReasonRequired'
  | 'nothingChanged';

export interface IRefusal {
  allowed: false;
  reason: RuleReason;
}
export type RuleCheck = { allowed: true } | IRefusal;

/** One write to a ticket: a missing field stays as it is, `null` empties it. Fits `ITicketFields` of the data layer. */
export interface ITicketChange {
  status?: TicketStatus;
  priority?: TicketPriority;
  assignedAgent?: IRulePerson | null;
  assignedAt?: string | null;
  inProgressAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  dueAt?: string | null;
  firstReplyDueAt?: string | null;
  firstReplyAt?: string | null;
  pendingSince?: string | null;
  isEscalated?: boolean;
  reopenCount?: number;
  resolutionHtml?: string;
  satisfactionScore?: number;
  satisfactionComment?: string;
  mergedIntoId?: number | null;
  mergedCount?: number;
}

export type AuditAction =
  | 'Created' | 'Assigned' | 'Unassigned' | 'StatusChanged' | 'Escalated' | 'Resolved' | 'Reopened' | 'Merged'
  | 'LinkedNotify' | 'UrgentComment' | 'AttachmentUploaded' | 'FieldChanged'
  | 'Draft Created' | 'Submitted for Approval' | 'Approved / Published' | 'Rejected / Returned' | 'Edited'
  | 'Version Restored' | 'Withdrawn' | 'Article Deleted'
  | 'Config Added' | 'Config Updated' | 'Config Deleted' | 'Config Enabled' | 'Config Disabled'
  // Only in rows of versions that had an assistant.
  | 'AI Connected' | 'AI Disconnected' | 'AI State Changed';

/** One row for HD_AuditLog. SharePoint adds the person and the time. */
export interface IAuditDraft {
  action: AuditAction;
  title: string;
  oldValue: string;
  newValue: string;
  details: string;
  ticketId?: number;
  articleId?: number;
}

/** Everything that belongs to one permitted action, to be written together. */
export interface ITicketPlan {
  allowed: true;
  change: ITicketChange;
  audit: IAuditDraft[];
}
export type PlanResult = ITicketPlan | IRefusal;
