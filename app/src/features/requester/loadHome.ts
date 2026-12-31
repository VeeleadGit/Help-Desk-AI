import { type ITicket, OPEN_STATUSES } from '../../domain';
import { finishedAt } from '../../rules';
import type { IServices } from '../../services/contracts';
import type { ITicketRow } from './loadTickets';

/** One person has few tickets. The limit only protects against a list that was filled by a program. */
const MOST = 1000;
const RECENT = 5;
const MONTHS = 6;
const CATEGORIES = 5;
const TEN_DAYS = 10 * 24 * 3600000;

export interface IHomeMonth {
  /** `2026-12` */
  month: string;
  created: number;
  resolved: number;
}

export interface IHome {
  open: number;
  /** The helpdesk waits for an answer of the person. */
  waiting: number;
  resolvedThisMonth: number;
  total: number;
  /** Tickets that wait for the person come first, then the latest change. */
  recent: ITicketRow[];
  months: IHomeMonth[];
  /** The largest first. An empty name stands for tickets without a category. */
  categories: { name: string; count: number }[];
}

const monthOf = (iso: string | undefined): string | undefined => {
  const date = new Date(iso ?? NaN);
  return isNaN(date.getTime()) ? undefined : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

/** Everything that the start page of an employee says about the own tickets, from one reading of the list. */
export async function loadHome(services: IServices): Promise<IHome> {
  const [{ items }, period] = await Promise.all([
    services.tickets.queryAll({ sortBy: 'modifiedAt', sortDescending: true }, MOST), services.reports.getPeriod('thisMonth')
  ]);
  const isWaiting = ({ status }: ITicket): boolean => status === 'Pending';
  const recent = [...items]
    .sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a)) || Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt))
    .slice(0, RECENT);
  const sla = await services.tickets.getSlaMap(recent);

  const from = Date.parse(period.from ?? '');
  const counts = new Map<string, number>();
  items.forEach(({ categoryName }) => counts.set(categoryName, (counts.get(categoryName) ?? 0) + 1));
  // Some days into the month, so that it is the same month in every time zone.
  const current = new Date(isNaN(from) ? Date.now() : from + TEN_DAYS);
  const months = Array.from({ length: MONTHS }, (_, index): IHomeMonth => {
    const month = monthOf(new Date(current.getFullYear(), current.getMonth() - (MONTHS - 1 - index), 10, 12).toISOString()) as string;
    return {
      month,
      created: items.filter(ticket => monthOf(ticket.createdAt) === month).length,
      resolved: items.filter(ticket => monthOf(finishedAt(ticket)) === month).length
    };
  });
  return {
    open: items.filter(({ status }) => OPEN_STATUSES.indexOf(status) >= 0).length,
    waiting: items.filter(isWaiting).length,
    resolvedThisMonth: items.filter(ticket => Date.parse(finishedAt(ticket) ?? '') >= from).length,
    total: items.length,
    recent: recent.map(ticket => ({ ticket, sla: sla[ticket.id], isPinned: false })),
    months,
    categories: Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, CATEGORIES)
  };
}
