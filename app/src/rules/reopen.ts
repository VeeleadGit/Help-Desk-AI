import type { WorkingCalendar } from './calendar';
import { HOUR, timeOf } from './calendar';
import { statusAudit } from './audit';
import type { IReopenSettings } from './settings';
import { dueAfterPause, isLinked } from './sla';
import { isOwnOrStaff, refuse } from './status';
import { plainText } from './text';
import type { IActor, IRuleTicket, ITicketChange, PlanResult, RuleCheck } from './types';

/** Last moment at which the requester can reopen; undefined for a ticket that has no resolution date. */
export function reopenDeadline(ticket: Pick<IRuleTicket, 'resolvedAt'>, { requesterDays }: IReopenSettings): Date | undefined {
  const resolved = timeOf(ticket.resolvedAt);
  return isNaN(resolved) ? undefined : new Date(resolved + requesterDays * 24 * HOUR);
}

/**
 * Only a resolved ticket can be reopened. The requester has the days of the settings, staff have no time limit.
 * Staff reopen the main ticket, not a linked one. A linked ticket whose main ticket is closed is Merged, so its
 * requester gets a refusal here too.
 */
export function checkReopen(ticket: IRuleTicket, actor: IActor, now: Date, settings: IReopenSettings): RuleCheck {
  if (!isOwnOrStaff(ticket, actor)) {
    return refuse('notOwnTicket');
  }
  if (ticket.status !== 'Resolved') {
    return refuse('notResolved');
  }
  if (actor.role !== 'requester') {
    return isLinked(ticket) ? refuse('linkedTicket') : { allowed: true };
  }
  const deadline = reopenDeadline(ticket, settings);
  return deadline && now.getTime() <= deadline.getTime() ? { allowed: true } : refuse('reopenWindowExpired');
}

/** Status New, one more reopening, same agent, no resolution date. The due date moves by the time spent in Resolved. */
export function planReopen(
  ticket: IRuleTicket, actor: IActor, calendar: WorkingCalendar, now: Date, settings: IReopenSettings, reason: string = ''
): PlanResult {
  const check = checkReopen(ticket, actor, now, settings);
  if (!check.allowed) {
    return check;
  }
  const change: ITicketChange = { status: 'New', reopenCount: (ticket.reopenCount || 0) + 1, resolvedAt: null };
  const due = dueAfterPause(ticket.dueAt, ticket.resolvedAt, calendar.forPriority(ticket.priority), now);
  if (due && due !== ticket.dueAt) {
    change.dueAt = due;
  }
  return { allowed: true, change, audit: [statusAudit(ticket, 'New', plainText(reason))] };
}

const STILL_BROKEN: readonly RegExp[] = [
  /\bre ?open(ing|ed)?\b/,
  /\bnot (yet )?(resolved|fixed|solved|working)\b/,
  /\b(is|are|was|were|does|do|did|has|have)n't (been )?(resolved|fixed|solved|work|working|fix)\b/,
  /\b(does|do|did) not (work|fix)\b/,
  /\bstill (an |the same |having |facing |seeing )?(issue|problem|error)s?\b/,
  /\bstill (happening|broken|failing|unresolved|facing the same)\b/,
  /\b(issue|problem|error)s? (still )?(persists?|remains?|continues?)\b/,
  /\bremains? unresolved\b/,
  /\b(investigate|investigation) further\b|\bfurther investigation\b/
];

/** True when a reply sounds as if the problem is not solved. The screen then *suggests* the Reopen button. */
export function suggestsReopening(replyHtml: string): boolean {
  const words = plainText(replyHtml)
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .trim();
  return STILL_BROKEN.some(pattern => pattern.test(words));
}
