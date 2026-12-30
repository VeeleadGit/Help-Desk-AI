import {
  OPEN_STATUSES, SOURCE_CHANNELS, type SourceChannel, TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority, type TicketSortField,
  type TicketStatus
} from '../../domain';

/** Filters of "My tickets". They live in the address, so that they survive a reload and the way back from a ticket. */
export type StatusFilter = 'open' | 'finished' | 'resolvedThisMonth' | TicketStatus;
export type CreatedFilter = 'today' | '7' | '30' | '90';

export interface ITicketFilters {
  text: string;
  status?: StatusFilter;
  priority?: TicketPriority;
  channel?: SourceChannel;
  created?: CreatedFilter;
  onlyPinned: boolean;
  sortBy: TicketSortField;
  sortDescending: boolean;
}

export const CREATED_FILTERS: readonly CreatedFilter[] = ['today', '7', '30', '90'];
export const FINISHED_STATUSES: readonly TicketStatus[] = ['Resolved', 'Closed', 'Merged'];
/** Statuses offered one by one. */
export const SINGLE_STATUSES: readonly TicketStatus[] = TICKET_STATUSES.filter(status => status !== 'Spam');
const GROUPS: readonly StatusFilter[] = ['open', 'finished', 'resolvedThisMonth'];
const SORT_FIELDS: readonly TicketSortField[] = ['id', 'createdAt', 'modifiedAt', 'dueAt', 'priority', 'status', 'title'];

/** Reads the address. Unknown values, for example from an old link, are ignored. */
export function readFilters(query: Record<string, string>): ITicketFilters {
  const known = <T extends string>(values: readonly T[], value: string | undefined): T | undefined => values.find(item => item === value);
  return {
    text: (query.q ?? '').slice(0, 200),
    status: known([...GROUPS, ...SINGLE_STATUSES], query.status),
    priority: known(TICKET_PRIORITIES, query.priority),
    channel: known(SOURCE_CHANNELS, query.channel),
    created: known(CREATED_FILTERS, query.created),
    onlyPinned: query.pinned === '1',
    sortBy: known(SORT_FIELDS, query.sort) ?? 'modifiedAt',
    sortDescending: query.order !== 'asc'
  };
}

export function writeFilters(filters: ITicketFilters): Record<string, string | undefined> {
  const isDefaultSort = filters.sortBy === 'modifiedAt' && filters.sortDescending;
  return {
    q: filters.text.trim() || undefined,
    status: filters.status,
    priority: filters.priority,
    channel: filters.channel,
    created: filters.created,
    pinned: filters.onlyPinned ? '1' : undefined,
    sort: isDefaultSort ? undefined : filters.sortBy,
    order: filters.sortDescending ? undefined : 'asc'
  };
}

export function hasFilters(filters: ITicketFilters): boolean {
  return !!(filters.text.trim() || filters.status || filters.priority || filters.channel || filters.created || filters.onlyPinned);
}

/** Undefined = every status. */
export function statusesOf(filter: StatusFilter | undefined): TicketStatus[] | undefined {
  switch (filter) {
    case undefined: return undefined;
    case 'open': return [...OPEN_STATUSES];
    case 'finished':
    case 'resolvedThisMonth': return [...FINISHED_STATUSES];
    default: return [filter];
  }
}

/** Start of the period: "Last 7 days" is today and the six days before. `today` is the start of today on the site. */
export function createdFrom(filter: CreatedFilter, today: string): string {
  const days = filter === 'today' ? 0 : Number(filter) - 1;
  return new Date(Date.parse(today) - days * 24 * 3600000).toISOString();
}
