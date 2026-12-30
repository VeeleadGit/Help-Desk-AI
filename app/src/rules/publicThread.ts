/**
 * The `PublicThread` column of a ticket: the public side of the conversation that the requester reads.
 * Staff browsers write it. Data model, section 5.
 */
import { timeOf } from './calendar';
import type { NotificationEvent } from './notificationTypes';
import type { TicketStatus } from './types';

export type ThreadKind = 'reply' | 'status' | 'merged' | 'reopened' | 'file';

export interface IThreadEntry {
  /** ID of the comment row, or one made by `threadEntryId`. Writing the same ID again replaces the entry. */
  id: string;
  at: string;
  by: string;
  kind: ThreadKind;
  /** Sanitised HTML. The caller sanitises on write and again on display. */
  html: string;
  /** Marks that staff set on a reply. */
  isImportant?: boolean;
  isUrgent?: boolean;
}

export const THREAD_MAX_CHARACTERS = 60000;

const KINDS: readonly ThreadKind[] = ['reply', 'status', 'merged', 'reopened', 'file'];

/** Reads the column. Damaged content gives an empty list; damaged entries are left out. */
export function parseThread(json: string | undefined): IThreadEntry[] {
  let stored: unknown;
  try {
    stored = JSON.parse(json || '[]');
  } catch {
    return [];
  }
  return Array.isArray(stored) ? stored.filter(isEntry) : [];
}

function isEntry(value: unknown): value is IThreadEntry {
  const entry = value as Partial<IThreadEntry> | undefined;
  return !!entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.html === 'string'
    && typeof entry.by === 'string' && !isNaN(timeOf(entry.at)) && KINDS.indexOf(entry.kind as ThreadKind) >= 0;
}

export interface IThreadResult {
  /** Text to store in the column. */
  json: string;
  entries: IThreadEntry[];
  /** Oldest entries that no longer fit; the caller moves them to the file `earlier-replies.html`. */
  overflow: IThreadEntry[];
}

/** Adds entries, oldest first and without duplicates, and keeps the column below its limit. */
export function addToThread(
  existing: IThreadEntry[], additions: IThreadEntry[], maxCharacters: number = THREAD_MAX_CHARACTERS
): IThreadResult {
  const byId: { [id: string]: IThreadEntry } = {};
  existing.concat(additions).forEach(entry => { byId[entry.id] = entry; });
  const all = Object.keys(byId).map(id => byId[id])
    .sort((a, b) => timeOf(a.at) - timeOf(b.at) || (a.id < b.id ? -1 : 1));
  // Two characters for the brackets, one comma per entry.
  let size = 2;
  let first = all.length;
  while (first > 0 && size + JSON.stringify(all[first - 1]).length + 1 <= maxCharacters) {
    first--;
    size += JSON.stringify(all[first]).length + 1;
  }
  const entries = all.slice(first);
  return { json: JSON.stringify(entries), entries, overflow: all.slice(0, first) };
}

/** ID for an entry that has no comment row, for example "status:Resolved:2026-12-25T10:00:00.000Z". */
export function threadEntryId(kind: ThreadKind, detail: string, at: string): string {
  return `${kind}:${detail}:${at}`;
}

const EVENT_BY_STATUS: Partial<Record<TicketStatus, NotificationEvent>> = {
  Assigned: 'Assigned', InProgress: 'In Progress', Pending: 'Pending Info', Resolved: 'Resolved',
  Closed: 'Closed', Merged: 'Merged', Escalated: 'Escalated'
};

/** The event a requester is told about when a ticket gets this status; undefined for New and Spam. */
export function eventForStatus(status: TicketStatus): NotificationEvent | undefined {
  return EVENT_BY_STATUS[status];
}

export function threadEvent(entry: Pick<IThreadEntry, 'id' | 'kind'>): NotificationEvent {
  if (entry.kind === 'status') {
    return eventForStatus(entry.id.split(':')[1] as TicketStatus) || 'In Progress';
  }
  return entry.kind === 'merged' ? 'Merged' : entry.kind === 'reopened' ? 'Reopened'
    : entry.kind === 'file' ? 'Attachment' : 'Reply';
}

export interface IBellState {
  lastReadAt?: string;
  readIds: string[];
}

export interface IBellItem {
  id: string;
  ticketId: number;
  event: NotificationEvent;
  at: string;
  by: string;
  isRead: boolean;
}

/** The requester's notifications, worked out from the threads of own tickets. Newest first. */
export function requesterBell(
  tickets: { id: number; thread: IThreadEntry[] }[], state: IBellState, isShown: (event: NotificationEvent) => boolean
): IBellItem[] {
  const lastRead = timeOf(state.lastReadAt);
  const items: IBellItem[] = [];
  tickets.forEach(ticket => ticket.thread.forEach(entry => {
    const event = threadEvent(entry);
    if (isShown(event)) {
      const id = `${ticket.id}/${entry.id}`;
      const isRead = timeOf(entry.at) <= lastRead || state.readIds.indexOf(id) >= 0;
      items.push({ id, ticketId: ticket.id, event, at: entry.at, by: entry.by, isRead });
    }
  }));
  return items.sort((a, b) => timeOf(b.at) - timeOf(a.at));
}
