import type { WorkingCalendar } from './calendar';
import { timeOf } from './calendar';
import { statusAudit } from './audit';
import type { IEscalationSettings } from './settings';
import { isLinked, isOpen, toIso } from './sla';
import { isOwnOrStaff, refuse, statusFields } from './status';
import { plainText } from './text';
import type { IActor, IRuleTicket, PlanResult, RuleCheck } from './types';

/** Escalated, and the new due date has not passed. After that date the ticket can be escalated again. */
export function isEscalationRunning(ticket: Pick<IRuleTicket, 'isEscalated' | 'dueAt'>, now: Date): boolean {
  return ticket.isEscalated && timeOf(ticket.dueAt) > now.getTime();
}

export function checkEscalation(
  ticket: IRuleTicket, actor: IActor, settings: IEscalationSettings, now: Date
): RuleCheck {
  if (!isOwnOrStaff(ticket, actor)) {
    return refuse('notOwnTicket');
  }
  if (!isOpen(ticket)) {
    return refuse('transition');
  }
  if (actor.role === 'requester') {
    if (ticket.status === 'Escalated') {
      return refuse('alreadyEscalated');
    }
    return settings.requesterCanEscalate[ticket.priority] ? { allowed: true } : refuse('escalationNotAllowed');
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  return isEscalationRunning(ticket, now) ? refuse('alreadyEscalated') : { allowed: true };
}

/** Sets Escalated and a due date `rescheduleDays` working days from now. A linked ticket keeps having no due date. */
export function planEscalation(
  ticket: IRuleTicket, actor: IActor, settings: IEscalationSettings, calendar: WorkingCalendar, now: Date,
  reason: string = ''
): PlanResult {
  const check = checkEscalation(ticket, actor, settings, now);
  if (!check.allowed) {
    return check;
  }
  const change = { ...statusFields(ticket, 'Escalated', calendar, now), isEscalated: true };
  const due = isLinked(ticket) ? undefined : toIso(calendar.addWorkingDays(now.getTime(), settings.rescheduleDays));
  if (due) {
    change.dueAt = due;
  }
  const by = actor.role === 'requester' ? 'the requester' : actor.name;
  const details = `Escalated by ${by}. ${plainText(reason)}`;
  return { allowed: true, change, audit: [statusAudit(ticket, 'Escalated', details)] };
}
