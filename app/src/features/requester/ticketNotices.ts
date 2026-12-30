import type { ITicket } from '../../domain';
import { isLinked, isOpen } from '../../rules';

export type TicketNotice = 'pending' | 'resolved' | 'reopenOver' | 'closed' | 'merged' | 'confirmation' | 'confirmationRefused' | 'linked' | 'escalated';

/** A confirmation that no staff browser has checked yet. Its owner can already see it, but it has no content of its own. */
export function isOpenConfirmation(ticket: ITicket): boolean {
  return !!ticket.sourceTicketNumber && !isLinked(ticket) && ticket.status === 'New' && !ticket.assignedAgent && !ticket.dueAt;
}

/**
 * A confirmation that belongs to somebody else's ticket, or to none. Staff browsers give it a due date when they make it an
 * ordinary ticket. Escalating sets a due date too, so it proves nothing on an escalated ticket.
 */
export function isRefusedConfirmation(ticket: ITicket): boolean {
  return !!ticket.sourceTicketNumber && !isLinked(ticket) && isOpen(ticket) && ticket.status !== 'Escalated' && !!ticket.dueAt;
}

/** Steps on a linked ticket reach the main ticket only when a staff browser passes them on. */
export function isAppliedLater(ticket: ITicket): boolean {
  return isLinked(ticket);
}

/** What the requester should know or do now, most important first. `canReopen` comes from the rules. */
export function noticesFor(ticket: ITicket, canReopen: boolean): TicketNotice[] {
  switch (ticket.status) {
    case 'Pending': return isLinked(ticket) ? ['pending', 'linked'] : ['pending'];
    case 'Resolved': return [canReopen ? 'resolved' : 'reopenOver'];
    case 'Closed': return ['closed'];
    case 'Merged': return ['merged'];
    case 'Spam': return [];
    default: {
      const notices: TicketNotice[] = [];
      if (isOpenConfirmation(ticket)) {
        notices.push('confirmation');
      }
      if (isRefusedConfirmation(ticket)) {
        notices.push('confirmationRefused');
      }
      if (ticket.status === 'Escalated') {
        notices.push('escalated');
      }
      if (isLinked(ticket) && !ticket.sourceTicketNumber) {
        notices.push('linked');
      }
      return notices;
    }
  }
}
