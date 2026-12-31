import type { IDateRange, IPageRequest, IPerson, IsoDate, Role } from './common';

export type NotificationEvent =
  | 'UnAssigned'
  | 'Assigned'
  | 'Reply'
  | 'Attachment'
  | 'Internal Note'
  | 'In Progress'
  | 'Pending Info'
  | 'Resolved'
  | 'Closed'
  | 'Merged'
  | 'Reopened'
  | 'Escalated'
  | 'SLA Warning'
  | 'SLA Breached'
  | 'Draft Created'
  | 'Submitted for Approval'
  | 'Resubmitted'
  | 'Approved / Published'
  | 'Rejected / Returned'
  | 'Withdrawn';
export const NOTIFICATION_EVENTS: readonly NotificationEvent[] = [
  'UnAssigned', 'Assigned', 'Reply', 'Attachment', 'Internal Note', 'In Progress', 'Pending Info', 'Resolved',
  'Closed', 'Merged', 'Reopened', 'Escalated', 'SLA Warning', 'SLA Breached', 'Draft Created', 'Submitted for Approval',
  'Resubmitted', 'Approved / Published', 'Rejected / Returned', 'Withdrawn'
];

export interface INotification {
  /** Row ID for staff rows; for requesters an ID worked out from the public thread. */
  id: string;
  event: NotificationEvent;
  message: string;
  createdAt: IsoDate;
  isRead: boolean;
  ticketId?: number;
  articleId?: number;
  /** For the link: the ID of an article changes when it is archived. Column KBArticleKey. */
  articleKey?: string;
  /** Who caused it. The bell hides role rows that the reader caused. */
  byEmail?: string;
  /** Name for `byEmail`. Both come from SharePoint's own Created By. */
  byName?: string;
  /** Is the writer a known member of the staff? Undefined when nobody can say. Staff lists only. */
  isFromStaff?: boolean;
  /** Set when the row is addressed to a role instead of one person. */
  toRole?: Role;
}

export interface INewNotification {
  event: NotificationEvent;
  message: string;
  ticketId?: number;
  /** Column KBArticleKey (text). */
  articleKey?: string;
  /** One person, or everybody in a role. */
  recipient: { person: IPerson } | { role: Role };
}

export type AuditAction =
  | 'Created'
  | 'Assigned'
  | 'Unassigned'
  | 'StatusChanged'
  | 'Escalated'
  | 'Resolved'
  | 'Reopened'
  | 'Merged'
  | 'LinkedNotify'
  | 'UrgentComment'
  | 'AttachmentUploaded'
  | 'FieldChanged'
  | 'Draft Created'
  | 'Submitted for Approval'
  | 'Approved / Published'
  | 'Rejected / Returned'
  | 'Edited'
  | 'Version Restored'
  | 'Withdrawn'
  | 'Article Deleted'
  | 'Config Added'
  | 'Config Updated'
  | 'Config Deleted'
  | 'Config Enabled'
  | 'Config Disabled'
  | 'AI Connected'
  | 'AI Disconnected'
  | 'AI State Changed';
export const AUDIT_ACTIONS: readonly AuditAction[] = [
  'Created', 'Assigned', 'Unassigned', 'StatusChanged', 'Escalated', 'Resolved', 'Reopened', 'Merged', 'LinkedNotify',
  'UrgentComment', 'AttachmentUploaded', 'FieldChanged', 'Draft Created', 'Submitted for Approval',
  'Approved / Published', 'Rejected / Returned', 'Edited', 'Version Restored', 'Withdrawn', 'Article Deleted',
  'Config Added', 'Config Updated', 'Config Deleted', 'Config Enabled', 'Config Disabled'
];
/** Written by versions that had an assistant. Their rows stay in the audit log under their own names. */
export const FORMER_AUDIT_ACTIONS: readonly AuditAction[] = ['AI Connected', 'AI Disconnected', 'AI State Changed'];

export interface INewAuditEntry {
  action: AuditAction;
  title: string;
  oldValue?: string;
  newValue?: string;
  details?: string;
  ticketId?: number;
  articleId?: number;
  articleKey?: string;
}

export interface IAuditEntry extends INewAuditEntry {
  id: number;
  at: IsoDate;
  by: IPerson;
}

export interface IAuditQuery extends IPageRequest {
  range?: IDateRange;
  actions?: AuditAction[];
  ticketId?: number;
  articleId?: number;
  articleKey?: string;
  byEmail?: string;
  text?: string;
}
