/**
 * Rows for HD_AuditLog. The text is stored data, like the names of the actions, and is written in English.
 * One action gives one row; the sample wrote two for "Resolved" and "Escalated".
 */
import { plainText, refNumber, shorten } from './text';
import type { AuditAction, IAuditDraft, IRuleTicket, TicketStatus } from './types';

/** Limit of a single-line text column. */
const LINE = 255;

type TicketRef = Pick<IRuleTicket, 'id'>;

function draft(
  action: AuditAction, title: string, oldValue: string, newValue: string, details: string,
  target: { ticketId?: number; articleId?: number } = {}
): IAuditDraft {
  return {
    action,
    title: shorten(title, LINE),
    oldValue: shorten(oldValue, LINE),
    newValue: shorten(newValue, LINE),
    details: details.trim(),
    ...target
  };
}

export function createdAudit(ticket: TicketRef, status: TicketStatus, channel: string): IAuditDraft {
  return draft('Created', `Ticket Created: ${refNumber(ticket.id)}`, '', status, `Source: ${channel}.`,
    { ticketId: ticket.id });
}

export function statusAudit(ticket: Pick<IRuleTicket, 'id' | 'status'>, to: TicketStatus, details: string): IAuditDraft {
  const from = ticket.status;
  let action: AuditAction = 'StatusChanged';
  if (to === 'Resolved' || to === 'Escalated' || to === 'Merged') {
    action = to;
  } else if (from === 'Resolved' && to === 'New') {
    action = 'Reopened';
  }
  const text = `Status changed from ${from} to ${to}.${details ? ` ${details}` : ''}`;
  return draft(action, `Status Changed: ${refNumber(ticket.id)}`, from, to, text, { ticketId: ticket.id });
}

/** Change of one field. `action` is FieldChanged unless the change has its own action, such as Assigned. */
export function fieldAudit(
  ticket: TicketRef, field: string, oldValue: string, newValue: string, action: AuditAction = 'FieldChanged'
): IAuditDraft {
  return draft(action, `${field} Changed: ${refNumber(ticket.id)}`, oldValue, newValue,
    `${field} changed from ${oldValue || '(empty)'} to ${newValue || '(empty)'}.`, { ticketId: ticket.id });
}

export function mergedChildAudit(
  ticket: Pick<IRuleTicket, 'id' | 'status'>, primary: Pick<IRuleTicket, 'id' | 'status'>, reason: string
): IAuditDraft {
  return draft('Merged', `Ticket Merged: ${refNumber(ticket.id)} into ${refNumber(primary.id)}`,
    ticket.status, primary.status, `Merged into ${refNumber(primary.id)}. Reason: ${reason}`, { ticketId: ticket.id });
}

export function mergedPrimaryAudit(
  primary: Pick<IRuleTicket, 'id' | 'status'>, childIds: number[], reason: string
): IAuditDraft {
  return draft('Merged', `Tickets Merged into ${refNumber(primary.id)}`, primary.status, primary.status,
    `Merged in: ${childIds.map(refNumber).join(', ')}. Reason: ${reason}`, { ticketId: primary.id });
}

/** Written on each linked ticket when the primary ticket is resolved. */
export function linkedNotifyAudit(linked: TicketRef, primaryId: number): IAuditDraft {
  return draft('LinkedNotify', `Linked Resolution Notice: ${refNumber(linked.id)}`, '', '',
    `Primary ticket ${refNumber(primaryId)} was resolved. The requester of this ticket was informed.`,
    { ticketId: linked.id });
}

export function urgentCommentAudit(ticket: TicketRef): IAuditDraft {
  return draft('UrgentComment', `Comment Marked Urgent: ${refNumber(ticket.id)}`, 'false', 'true',
    'A comment was marked as urgent.', { ticketId: ticket.id });
}

export function attachmentAudit(ticket: TicketRef, fileName: string): IAuditDraft {
  return draft('AttachmentUploaded', `Attachment Added: ${refNumber(ticket.id)}`, '', fileName,
    `File ${fileName} was added.`, { ticketId: ticket.id });
}

export type ArticleAuditAction = Extract<AuditAction,
  'Draft Created' | 'Submitted for Approval' | 'Approved / Published' | 'Rejected / Returned' | 'Edited'
  | 'Version Restored' | 'Withdrawn' | 'Article Deleted'>;

export function articleAudit(
  action: ArticleAuditAction, article: { id: number; title: string }, oldStatus: string, newStatus: string,
  details: string = ''
): IAuditDraft {
  return draft(action, `${action}: ${article.title}`, oldStatus, newStatus, details, { articleId: article.id });
}

export type ConfigAuditAction = Extract<AuditAction,
  'Config Added' | 'Config Updated' | 'Config Deleted' | 'Config Enabled' | 'Config Disabled'
  | 'AI Connected' | 'AI Disconnected' | 'AI State Changed'>;

/** Values longer than one line are cut in their columns and written in full in the details. */
export function configAudit(
  action: ConfigAuditAction, area: string, description: string, oldValue: string = '', newValue: string = ''
): IAuditDraft {
  const isLong = oldValue.length > LINE || newValue.length > LINE;
  const full = isLong ? `\nBefore: ${oldValue}\nAfter: ${newValue}` : '';
  return draft(action, `Configuration: ${area}`, oldValue, newValue, `${plainText(description)}${full}`);
}
