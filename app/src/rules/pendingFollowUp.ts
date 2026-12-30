/**
 * Tickets that wait for the requester. There is no background service, so nothing happens by itself: supervisors get
 * a list and decide. The sample had these settings, but its automatic closing was switched off.
 */
import type { WorkingCalendar } from './calendar';
import { HOUR, timeOf } from './calendar';
import { statusAudit } from './audit';
import type { IPendingSettings } from './settings';
import { isLinked } from './sla';
import { isOwnOrStaff, refuse, statusFields } from './status';
import type { IActor, IRuleTicket, PlanResult } from './types';

export type FollowUpStage = 'none' | 'reminder1' | 'reminder2' | 'close';

/** Clock hours, not working hours, as the names and values in the sample suggest. */
export function followUpStage(
  ticket: Pick<IRuleTicket, 'status' | 'pendingSince' | 'mergedIntoId'>, settings: IPendingSettings, now: Date
): FollowUpStage {
  const waited = (now.getTime() - timeOf(ticket.pendingSince)) / HOUR;
  if (!settings.enabled || ticket.status !== 'Pending' || isLinked(ticket) || !(waited >= settings.reminder1Hours)) {
    return 'none';
  }
  if (waited >= settings.autoCloseHours) {
    return 'close';
  }
  return waited >= settings.reminder2Hours ? 'reminder2' : 'reminder1';
}

/**
 * The requester answered: the ticket goes back to work and the clock runs again from this moment. Without an agent it
 * goes back to the queue. The requester's own browser writes this; a staff browser repeats it when that write failed.
 */
export function planAnswer(ticket: IRuleTicket, actor: IActor, calendar: WorkingCalendar, now: Date): PlanResult {
  if (!isOwnOrStaff(ticket, actor)) {
    return refuse('notOwnTicket');
  }
  if (ticket.status !== 'Pending') {
    return refuse('notPending');
  }
  const to = ticket.assignedAgent ? 'InProgress' : 'New';
  return { allowed: true, change: statusFields(ticket, to, calendar, now), audit: [statusAudit(ticket, to, 'The requester answered.')] };
}

/** Did somebody write after the ticket began to wait? `times`: moments of the requester's own comments. */
export function isAnswered(ticket: Pick<IRuleTicket, 'status' | 'pendingSince'>, times: string[]): boolean {
  const since = timeOf(ticket.pendingSince);
  return ticket.status === 'Pending' && times.some(time => timeOf(time) > since);
}

/**
 * "Close selected" for supervisors: Pending, Resolved, Closed in one write, with both dates and an audit row for each
 * step. `resolutionHtml` is the text the requester sees as the solution, for example "Closed without an answer".
 */
export function planCloseWithoutAnswer(
  ticket: IRuleTicket, actor: IActor, settings: IPendingSettings, calendar: WorkingCalendar, now: Date,
  resolutionHtml: string
): PlanResult {
  if (actor.role !== 'supervisor') {
    return refuse('role');
  }
  if (ticket.status !== 'Pending') {
    return refuse('notPending');
  }
  if (followUpStage(ticket, settings, now) !== 'close') {
    return refuse('tooEarly');
  }
  return {
    allowed: true,
    change: {
      ...statusFields(ticket, 'Resolved', calendar, now),
      ...statusFields({ status: 'Resolved', priority: 'Medium' }, 'Closed', calendar, now),
      resolutionHtml
    },
    audit: [
      statusAudit(ticket, 'Resolved', 'The requester did not answer.'),
      statusAudit({ id: ticket.id, status: 'Resolved' }, 'Closed', 'Closed by a supervisor.')
    ]
  };
}
