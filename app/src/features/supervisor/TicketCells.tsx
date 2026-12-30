import * as React from 'react';
import { formatDateTime, type IColumn, PersonCell, PriorityBadge, TatShort, TicketName } from '../../components';
import type { ITicket, TicketPriority } from '../../domain';
import { supervisorStrings as text } from '../../loc';
import type { ISlaInfo } from '../../services/contracts';
import { RouteLink } from '../../shell/router';
import styles from './Supervisor.module.scss';

export const TicketLink: React.FC<{ ticket: Pick<ITicket, 'id' | 'number'> }> = ({ ticket }) => (
  <RouteLink to={`/tickets/${ticket.id}`} className={styles.ticketLink}>{ticket.number}</RouteLink>
);

/** Columns that every ticket table of this area starts with: ticket, priority, turnaround time, agent. `ticketOf` lets the rows hold more than the ticket. */
export function ticketColumns<T>(ticketOf: (row: T) => ITicket, slaOf?: (row: T) => ISlaInfo | undefined): IColumn<T>[] {
  return [
    {
      key: 'title', header: text.ticket, width: '38%', isRowHeader: true,
      render: row => <TicketName ticket={ticketOf(row)} meta={[ticketOf(row).requester.name, ticketOf(row).categoryName || text.noCategory].filter(Boolean).join(' \u00b7 ')} />
    },
    { key: 'priority', header: text.priority, render: row => <PriorityBadge priority={ticketOf(row).priority} /> },
    ...(slaOf ? [{ key: 'state', header: text.tat, render: (row: T) => <TatShort sla={slaOf(row)} /> }] : []),
    { key: 'agent', header: text.agent, isOptional: true, render: row => <PersonCell person={ticketOf(row).assignedAgent} /> }
  ];
}

export const dueColumn = <T extends { ticket: ITicket }>(): IColumn<T> => ({
  key: 'due', header: text.due, isShort: true, isOptional: true, render: row => formatDateTime(row.ticket.dueAt)
});

export interface ITicketFilter {
  search?: string;
  priority?: TicketPriority;
  categoryId?: number;
}

/** Filter for tickets that are already loaded, so that all rows of a figure can be searched at once. */
export function matchesTicket(ticket: ITicket, { search = '', priority, categoryId }: ITicketFilter): boolean {
  const wanted = search.trim().toLowerCase();
  return (!priority || ticket.priority === priority)
    && (!categoryId || ticket.categoryId === categoryId)
    && (!wanted || [ticket.number, ticket.title, ticket.requester.name, ticket.assignedAgent?.name ?? '']
      .some(value => value.toLowerCase().indexOf(wanted) >= 0));
}
