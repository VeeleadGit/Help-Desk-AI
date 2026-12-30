import type { IPage, ITicket, ITicketQuery } from '../../domain';
import { finishedAt } from '../../rules';
import type { IServices, ISlaInfo } from '../../services/contracts';
import { createdFrom, type ITicketFilters, statusesOf } from './ticketFilters';

export interface ITicketRow {
  ticket: ITicket;
  sla: ISlaInfo;
  isPinned: boolean;
}

const RECENT = 7;

/** One page of own tickets that match the filters. Pinned tickets come first on the first page and are not repeated later. */
export async function loadTickets(
  services: IServices, filters: ITicketFilters, pins: readonly number[], request: { cursor?: string; pageSize: number }
): Promise<IPage<ITicketRow>> {
  const { tickets } = services;
  if (filters.onlyPinned && pins.length === 0) {
    return { items: [] };
  }
  const query = await toQuery(services, filters);
  const isFirstPage = !request.cursor;
  const pinned = pins.length > 0 && isFirstPage ? (await tickets.query({ ...query, ids: [...pins], pageSize: 200 })).items : [];
  let page: IPage<ITicket> = { items: [] };
  if (filters.onlyPinned) {
    return { items: await withSla(services, await inPeriod(services, filters, pinned), pins) };
  }
  if (filters.status === 'resolvedThisMonth') {
    // The date depends on the status (closed or resolved), which a list query cannot express. One person has few of them.
    page = { items: (await tickets.queryAll(query)).items };
  } else {
    page = await tickets.query({ ...query, ...request });
  }
  const others = page.items.filter(ticket => pins.indexOf(ticket.id) < 0);
  const items = await inPeriod(services, filters, [...pinned, ...others]);
  return { items: await withSla(services, items, pins), nextCursor: page.nextCursor };
}

/** The tickets that changed last, pinned ones first, for the start page. */
export async function loadRecentTickets(services: IServices, pins: readonly number[]): Promise<ITicketRow[]> {
  const filters: ITicketFilters = { text: '', onlyPinned: false, sortBy: 'modifiedAt', sortDescending: true };
  return (await loadTickets(services, filters, pins, { pageSize: RECENT })).items.slice(0, RECENT);
}

async function toQuery(services: IServices, filters: ITicketFilters): Promise<ITicketQuery> {
  const today = filters.created ? (await services.reports.getPeriod('today')).from : undefined;
  return {
    text: filters.text.trim() || undefined,
    statuses: statusesOf(filters.status),
    priorities: filters.priority && [filters.priority],
    channels: filters.channel && [filters.channel],
    created: filters.created && today ? { from: createdFrom(filters.created, today) } : undefined,
    sortBy: filters.sortBy,
    sortDescending: filters.sortDescending
  };
}

/** "Resolved this month" counts like the card on the start page. */
async function inPeriod(services: IServices, filters: ITicketFilters, tickets: ITicket[]): Promise<ITicket[]> {
  if (filters.status !== 'resolvedThisMonth') {
    return tickets;
  }
  const { from, to } = await services.reports.getPeriod('thisMonth');
  return tickets.filter(ticket => {
    const time = Date.parse(finishedAt(ticket) ?? '');
    return !isNaN(time) && (!from || time >= Date.parse(from)) && (!to || time <= Date.parse(to));
  });
}

async function withSla(services: IServices, tickets: ITicket[], pins: readonly number[]): Promise<ITicketRow[]> {
  const sla = await services.tickets.getSlaMap(tickets);
  return tickets.map(ticket => ({ ticket, sla: sla[ticket.id], isPinned: pins.indexOf(ticket.id) >= 0 }));
}
