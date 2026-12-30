import type { WorkingCalendar } from './calendar';
import { planStatusChange, refuse } from './status';
import type { IActor, IRuleTicket, PlanResult } from './types';

/** Back to the queue as New. The due date stays the one counted from creation. */
export function planRestoreFromSpam(
  ticket: IRuleTicket, actor: IActor, calendar: WorkingCalendar, now: Date
): PlanResult {
  if (actor.role === 'requester') {
    return refuse('role');
  }
  return ticket.status === 'Spam' ? planStatusChange(ticket, 'New', actor, calendar, now) : refuse('transition');
}
