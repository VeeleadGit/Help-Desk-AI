import { AppError, type ITicket } from '../../domain';
import type { ITicketService } from '../../services/contracts';

/**
 * Stops a form whose values were changed by somebody else while it was open. Only the named fields count: a new reply
 * also gives the ticket a new version, and must not stop anybody.
 */
export async function demandUnchanged(tickets: ITicketService, seen: ITicket, fields: 'agent' | 'classification'): Promise<void> {
  const now = (await tickets.query({ ids: [seen.id], pageSize: 1 })).items[0];
  const valueOf = (ticket: ITicket): string => (fields === 'agent' ? (ticket.assignedAgent?.email ?? '').toLowerCase()
    : [ticket.priority, ticket.type, ticket.categoryId, ticket.subCategoryId].join('|'));
  if (now && valueOf(now) !== valueOf(seen)) {
    throw new AppError('conflict', 'The ticket was changed by somebody else.');
  }
}
