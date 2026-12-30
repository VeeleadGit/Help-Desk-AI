import type { WorkingCalendar } from './calendar';
import { fieldAudit, statusAudit } from './audit';
import { dueAfterPause, dueDate, isLinked, isOpen } from './sla';
import type { SlaTargets } from './settings';
import { plainText, samePerson } from './text';
import type {
  IActor, IAuditDraft, IRefusal, IRuleTicket, ITicketChange, PlanResult, RuleCheck, TicketPriority, TicketStatus
} from './types';

const WORKING: readonly TicketStatus[] = ['Assigned', 'InProgress', 'Pending', 'Escalated'];

function fromWorking(status: TicketStatus): TicketStatus[] {
  return WORKING.filter(other => other !== status).concat('New', 'Resolved', 'Spam');
}

/** Data model, section 6. Closed and Merged are final. Conditions are checked in `checkStatusChange`. */
export const TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  New: WORKING.concat('Resolved', 'Spam'),
  Assigned: fromWorking('Assigned'),
  InProgress: fromWorking('InProgress'),
  Pending: fromWorking('Pending'),
  Escalated: fromWorking('Escalated'),
  Resolved: ['New', 'Closed', 'Merged'],
  Closed: [],
  Merged: [],
  Spam: ['New']
};

export function refuse(reason: IRefusal['reason']): IRefusal {
  return { allowed: false, reason };
}

export function isStaff(actor: Pick<IActor, 'role'>): boolean {
  return actor.role === 'agent' || actor.role === 'supervisor';
}

/** A requester may act on own tickets only. SharePoint enforces it too. */
export function isOwnOrStaff(ticket: Pick<IRuleTicket, 'requester'>, actor: IActor): boolean {
  return isStaff(actor) || samePerson(ticket.requester, actor);
}

/** Closing a linked ticket keeps the link visible: it becomes Merged. */
export function targetStatus(ticket: Pick<IRuleTicket, 'mergedIntoId'>, wanted: TicketStatus): TicketStatus {
  return wanted === 'Closed' && isLinked(ticket) ? 'Merged' : wanted;
}

/**
 * May this person set this status with the status control? Merge, Escalate, Reopen and Unassign are actions of their
 * own, because more than the status changes; the reason then names the action to use.
 */
export function checkStatusChange(ticket: IRuleTicket, to: TicketStatus, actor: IActor): RuleCheck {
  if (!isOwnOrStaff(ticket, actor)) {
    return refuse('notOwnTicket');
  }
  if (ticket.status === to) {
    return refuse('nothingChanged');
  }
  if (TRANSITIONS[ticket.status].indexOf(to) < 0) {
    return refuse('transition');
  }
  if (to === 'Merged') {
    return refuse('useMerge');
  }
  if (to === 'Escalated') {
    return refuse('useEscalate');
  }
  if (to === 'New' && ticket.status !== 'Spam') {
    return refuse(ticket.status === 'Resolved' ? 'useReopen' : 'useUnassign');
  }
  if (to === 'Closed') {
    return checkClose(ticket, actor);
  }
  if (!isStaff(actor)) {
    return refuse('role');
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  if (to === 'Assigned' && !ticket.assignedAgent) {
    return refuse('agentRequired');
  }
  return to === 'Spam' && ticket.mergedCount > 0 ? refuse('hasLinkedTickets') : { allowed: true };
}

/** The own requester or a supervisor closes. Staff close a linked ticket by closing the main ticket. */
function checkClose(ticket: IRuleTicket, actor: IActor): RuleCheck {
  if (ticket.status !== 'Resolved') {
    return refuse('notResolved');
  }
  if (actor.role === 'requester') {
    return { allowed: true };
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  return actor.role === 'supervisor' ? { allowed: true } : refuse('role');
}

/** Statuses to offer in the status control. Resolved asks for a resolution text next. */
export function statusChoices(ticket: IRuleTicket, actor: IActor): TicketStatus[] {
  return TRANSITIONS[ticket.status].filter(to => checkStatusChange(ticket, to, actor).allowed);
}

/**
 * Fields that always change together with the status: its date, the start of a pause, and the due date after a pause.
 * This is the only place where these fields are worked out.
 */
export function statusFields(
  ticket: Pick<IRuleTicket, 'status' | 'priority' | 'dueAt' | 'pendingSince'>, to: TicketStatus, calendar: WorkingCalendar, now: Date
): ITicketChange {
  const at = now.toISOString();
  const change: ITicketChange = { status: to };
  if (to === 'Assigned') {
    change.assignedAt = at;
  } else if (to === 'InProgress') {
    change.inProgressAt = at;
  } else if (to === 'Resolved') {
    change.resolvedAt = at;
  } else if (to === 'Closed' || to === 'Merged') {
    change.closedAt = at;
  }
  if (to === 'Pending') {
    change.pendingSince = at;
  } else if (ticket.status === 'Pending') {
    change.pendingSince = null;
    const due = dueAfterPause(ticket.dueAt, ticket.pendingSince, calendar.forPriority(ticket.priority), now);
    if (due && due !== ticket.dueAt) {
      change.dueAt = due;
    }
  }
  return change;
}

export function planStatusChange(
  ticket: IRuleTicket, wanted: TicketStatus, actor: IActor, calendar: WorkingCalendar, now: Date,
  /** Required for Resolved. */
  resolutionHtml: string = ''
): PlanResult {
  const check = checkStatusChange(ticket, wanted, actor);
  if (!check.allowed) {
    return check;
  }
  const to = targetStatus(ticket, wanted);
  const change = statusFields(ticket, to, calendar, now);
  const resolution = plainText(resolutionHtml);
  if (to === 'Resolved') {
    if (!resolution) {
      return refuse('resolutionRequired');
    }
    change.resolutionHtml = resolutionHtml;
  }
  return { allowed: true, change, audit: [statusAudit(ticket, to, to === 'Resolved' ? resolution : '')] };
}

export interface IClassificationInput {
  priority?: TicketPriority;
  type?: string;
  /** Names, not IDs: they are compared and written to the audit log. */
  categoryName?: string;
  subCategoryName?: string;
}

/**
 * Priority, type and category. A new priority gives a new due date, counted from creation, except for escalated
 * tickets. When an agent moves an assigned ticket to another category, it goes back to the queue, as in the sample.
 * The caller writes type and category IDs; `change` holds what follows from them.
 */
export function planClassification(
  ticket: IRuleTicket & { type: string }, input: IClassificationInput, actor: IActor, targets: SlaTargets,
  calendar: WorkingCalendar, now: Date
): PlanResult {
  if (!isStaff(actor)) {
    return refuse('role');
  }
  if (!isOpen(ticket)) {
    return refuse('transition');
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  const audit: IAuditDraft[] = [];
  const compare = (field: string, before: string, after: string | undefined): boolean => {
    const isNew = after !== undefined && after !== before;
    if (isNew) {
      audit.push(fieldAudit(ticket, field, before, after || ''));
    }
    return isNew;
  };
  const newPriority = compare('Priority', ticket.priority, input.priority);
  compare('Ticket Type', ticket.type, input.type);
  const newCategory = compare('Category', ticket.categoryName, input.categoryName);
  compare('Sub-Category', ticket.subCategoryName, input.subCategoryName);
  if (audit.length === 0) {
    return refuse('nothingChanged');
  }
  let change: ITicketChange = {};
  if (newCategory && actor.role === 'agent' && ticket.assignedAgent) {
    change = unassignedFields(ticket, calendar, now);
    audit.push(fieldAudit(ticket, 'Assigned Agent', ticket.assignedAgent.name, '', 'Unassigned'));
  }
  if (newPriority && input.priority) {
    change.priority = input.priority;
    const due = ticket.isEscalated ? undefined : dueDate(ticket.createdAt, input.priority, targets, calendar);
    if (due) {
      change.dueAt = due;
    }
    if (!ticket.firstReplyAt) {
      change.firstReplyDueAt = dueDate(ticket.createdAt, input.priority, targets, calendar, 'firstReply');
    }
  }
  return { allowed: true, change, audit };
}

/** Back to the queue: status New and no agent. */
export function unassignedFields(ticket: IRuleTicket, calendar: WorkingCalendar, now: Date): ITicketChange {
  return { ...statusFields(ticket, 'New', calendar, now), assignedAgent: null, assignedAt: null };
}
