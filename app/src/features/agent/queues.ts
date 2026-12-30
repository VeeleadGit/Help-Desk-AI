import {
  type IDateRange, type IPerson, type ITicketQuery, OPEN_STATUSES, type Role, TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority,
  type TicketSortField, type TicketStatus
} from '../../domain';
import type { AgentQueue, SupervisorQueue } from '../../rules';

/** Queues of `src/rules/queues.ts`, and lists that are no queue but need a way to be found. */
export type QueueName = AgentQueue | SupervisorQueue | 'open' | 'linked' | 'attention' | 'waiting';

export const QUEUES: Record<'agent' | 'supervisor', readonly QueueName[]> = {
  agent: ['open', 'mine', 'attention', 'unassigned', 'waiting', 'resolved', 'linked', 'spam'],
  supervisor: ['open', 'breached', 'unassigned', 'assigned', 'waiting', 'resolved', 'linked', 'spam']
};

const FINISHED: readonly TicketStatus[] = ['Resolved', 'Closed', 'Merged'];
/** Statuses in which the clock runs. Pending tickets are never overdue. */
const RUNNING: readonly TicketStatus[] = OPEN_STATUSES.filter(status => status !== 'Pending');
const SORT_FIELDS: readonly TicketSortField[] = ['id', 'createdAt', 'dueAt', 'modifiedAt', 'priority', 'status', 'title'];

export interface IQueueFilters {
  queue: QueueName;
  status?: TicketStatus;
  priority?: TicketPriority;
  categoryId?: number;
  /** User ID. Addresses of pages never hold an e-mail address. */
  agentId?: number;
  /** Calendar days, "2026-12-01". */
  from?: string;
  to?: string;
  text: string;
  sortBy: TicketSortField;
  sortDescending: boolean;
}

/** Statuses that can occur in a list, for the status filter. */
export function statusesOf(queue: QueueName): readonly TicketStatus[] {
  switch (queue) {
    case 'resolved': return FINISHED;
    case 'attention':
    case 'breached': return RUNNING;
    case 'waiting': return [];
    case 'spam': return [];
    case 'linked': return TICKET_STATUSES.filter(status => status !== 'Spam');
    default: return OPEN_STATUSES;
  }
}

/** Work starts with the most urgent ticket. Lists of finished work start with the newest. */
const isByDueDate = (queue: QueueName): boolean => queue !== 'resolved' && queue !== 'linked' && queue !== 'spam';

const DAY = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const toId = (text: string | undefined): number | undefined => (/^[1-9]\d*$/.test(text ?? '') ? Number(text) : undefined);

/** Reads the filters from the address. Values that do not exist are ignored. */
export function readFilters(query: Record<string, string>, role: Role): IQueueFilters {
  const queues = QUEUES[role === 'supervisor' ? 'supervisor' : 'agent'];
  const queue = queues.find(name => name === query.queue) ?? queues[0];
  return {
    queue,
    status: statusesOf(queue).find(status => status === query.status),
    priority: TICKET_PRIORITIES.find(priority => priority === query.priority),
    categoryId: toId(query.category),
    agentId: role === 'supervisor' ? toId(query.agent) : undefined,
    from: DATE.test(query.from ?? '') ? query.from : undefined,
    to: DATE.test(query.to ?? '') ? query.to : undefined,
    text: query.q ?? '',
    sortBy: SORT_FIELDS.find(field => field === query.sort) ?? (isByDueDate(queue) ? 'dueAt' : 'id'),
    sortDescending: query.sort ? query.desc === '1' : !isByDueDate(queue)
  };
}

/** The address for the filters, without values that are the default. */
export function writeFilters(filters: IQueueFilters): Record<string, string | undefined> {
  const isDefaultSort = isByDueDate(filters.queue)
    ? filters.sortBy === 'dueAt' && !filters.sortDescending : filters.sortBy === 'id' && filters.sortDescending;
  return {
    queue: filters.queue,
    status: filters.status,
    priority: filters.priority,
    category: filters.categoryId?.toString(),
    agent: filters.agentId?.toString(),
    from: filters.from,
    to: filters.to,
    q: filters.text.trim() || undefined,
    sort: isDefaultSort ? undefined : filters.sortBy,
    desc: !isDefaultSort && filters.sortDescending ? '1' : undefined
  };
}

export function isFiltered(filters: IQueueFilters): boolean {
  return !!(filters.status || filters.priority || filters.categoryId || filters.agentId || filters.from || filters.to || filters.text.trim());
}

/** Keeps the search and the shared filters, and drops what the other list does not know. */
export function switchQueue(filters: IQueueFilters, queue: QueueName, role: Role): IQueueFilters {
  return readFilters({ ...onlyText(writeFilters(filters)), queue, sort: '', desc: '' }, role);
}

function onlyText(query: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  Object.keys(query).forEach(key => {
    const value = query[key];
    if (value !== undefined) {
      result[key] = value;
    }
  });
  return result;
}

export interface IQueueContext {
  me: IPerson;
  now: Date;
  /** The chosen agent, found by ID. */
  agent?: IPerson;
  /** The chosen days as moments in the time zone of the site. */
  created?: IDateRange;
}

/** The tickets of a list alone, for its count. */
export function queueQuery(queue: QueueName, { me, now }: Pick<IQueueContext, 'me' | 'now'>): ITicketQuery {
  const open = [...OPEN_STATUSES];
  switch (queue) {
    case 'mine': return { assignedTo: me.email, statuses: open, isLinked: false };
    case 'unassigned': return { assignedTo: null, statuses: open, isLinked: false };
    case 'others': return { isAssigned: true, notAssignedTo: me.email, statuses: open, isLinked: false };
    case 'assigned': return { isAssigned: true, statuses: open, isLinked: false };
    case 'open': return { statuses: open, isLinked: false };
    case 'breached': return { isAssigned: true, statuses: [...RUNNING], due: { to: now.toISOString() }, isLinked: false };
    // Overdue, or due before the same time tomorrow. Waiting tickets are left out, because their clock stands still.
    case 'attention': return { assignedTo: me.email, statuses: [...RUNNING], due: { to: new Date(now.getTime() + DAY).toISOString() }, isLinked: false };
    case 'waiting': return { statuses: ['Pending'], isLinked: false };
    case 'resolved': return { statuses: [...FINISHED], isLinked: false };
    case 'linked': return { isLinked: true };
    case 'spam': return { statuses: ['Spam'], isLinked: false };
  }
}

/** Finished and waiting tickets are, for agents, their own. */
export function roleQuery(queue: QueueName, role: Role, context: Pick<IQueueContext, 'me' | 'now'>): ITicketQuery {
  const query = queueQuery(queue, context);
  return (queue === 'resolved' || queue === 'waiting') && role !== 'supervisor' ? { ...query, assignedTo: context.me.email } : query;
}

export function filteredQuery(filters: IQueueFilters, role: Role, context: IQueueContext): ITicketQuery {
  const base = roleQuery(filters.queue, role, context);
  const text = filters.text.trim();
  return {
    ...base,
    ...(filters.status ? { statuses: [filters.status] } : {}),
    ...(filters.priority ? { priorities: [filters.priority] } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    // A list of tickets without an agent has no agent to filter by.
    ...(context.agent && base.assignedTo === undefined ? { assignedTo: context.agent.email } : {}),
    ...(context.created ? { created: context.created } : {}),
    ...(text ? { text } : {}),
    sortBy: filters.sortBy,
    sortDescending: filters.sortDescending
  };
}

/** Pinned tickets first, on the first page only; they are left out of their normal place on every page. */
export function withPins<T extends { id: number }>(pinned: readonly T[], page: readonly T[], pinnedIds: readonly number[], pageNumber: number): T[] {
  const others = page.filter(ticket => pinnedIds.indexOf(ticket.id) < 0);
  return pageNumber === 1 ? [...pinned, ...others] : others;
}

/** Statuses that can be given to several tickets at once. "Resolved" asks for the solution, "Escalated" and "New" are own steps. */
export function bulkStatuses(queue: QueueName, role: Role): TicketStatus[] {
  switch (queue) {
    case 'spam': return ['New'];
    case 'resolved': return role === 'supervisor' ? ['Closed'] : [];
    case 'linked': return [];
    default: return ['InProgress', 'Pending', 'Spam'];
  }
}
