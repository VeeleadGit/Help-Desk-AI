import {
  AppError, type IAttachment, type IFileUpload, type IPage, type IPageRequest, type IPublicThreadEntry, type ITicket,
  type ITicketLink, type ITicketQuery, type IsoDate, TICKET_PRIORITIES, TICKET_STATUSES
} from '../../domain';
import type {
  ICommentStore, IFieldChange, INewComment, IStoredComment, ITicketFields, ITicketLinkQuery, ITicketLinkStore, ITicketStore, ITrustedFields
} from '../contracts';
import { ALL_TRUSTED, firstTrust, type ICopiedFields, nextTrust } from '../../rules/provenance';
import type { MemoryDatabase } from './MemoryDatabase';
import { clone, contains, inRange, pageOf, sameText } from './paging';

const CREATION_MS = 5 * 60000;

function copiedFields(row: ITicket): ICopiedFields {
  return { status: row.status, solution: row.resolutionHtml, agent: row.assignedAgent?.email ?? '' };
}

export class MemoryTicketStore implements ITicketStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public query(query: ITicketQuery): Promise<IPage<ITicket>> {
    return this._db.call(() => pageOf(this._find(query), query));
  }

  public count(query: ITicketQuery): Promise<number> {
    return this._db.call(() => this._find(query).length);
  }

  public get(id: number): Promise<ITicket> {
    return this._db.call(() => clone(this._row(id)));
  }

  public create(fields: ITicketFields): Promise<ITicket> {
    return this._db.call(() => {
      const db = this._db;
      db.demand(db.has('requester') || db.isStaff);
      const id = db.nextId('tickets', db.tables.tickets);
      const now = db.now();
      const row: ITicket = {
        id,
        number: `HD-${id}`,
        isNumberStored: false,
        etag: '1',
        title: '',
        descriptionHtml: '',
        priority: 'Medium',
        status: 'New',
        type: 'Incident',
        requester: db.me,
        createdBy: db.me,
        categoryName: '',
        subCategoryName: '',
        createdAt: now,
        modifiedAt: now,
        modifiedBy: db.me,
        isEscalated: false,
        reopenCount: 0,
        resolutionHtml: '',
        satisfactionComment: '',
        channel: 'Portal',
        aiAnswerShown: false,
        aiAnswerText: '',
        mergedCount: 0,
        hasAttachments: false
      };
      this._write(row, fields);
      if (!db.isStaff) {
        db.trust[id] = firstTrust(copiedFields(row));
      }
      db.tables.tickets.push(row);
      return clone(row);
    });
  }

  public update(id: number, fields: ITicketFields, etag?: string): Promise<ITicket> {
    return this._db.call(() => {
      const row = this._row(id);
      if (etag !== undefined && etag !== row.etag) {
        throw new AppError('conflict', 'The ticket was changed by somebody else.');
      }
      const before = copiedFields(row);
      this._write(row, fields);
      this._judge(row, before);
      this._touch(row);
      return clone(row);
    });
  }

  public getPublicThread(id: number): Promise<{ entries: IPublicThreadEntry[]; etag: string }> {
    return this._db.call(() => {
      this._row(id);
      return { entries: clone(this._db.threadOf(id)), etag: String(this._db.threadEtags[id] ?? 1) };
    });
  }

  public listPublicThreads(ids: number[]): Promise<{ ticketId: number; entries: IPublicThreadEntry[] }[]> {
    return this._db.call(() => this._visible()
      .filter(ticket => ids.indexOf(ticket.id) >= 0)
      .map(ticket => ({ ticketId: ticket.id, entries: clone(this._db.threadOf(ticket.id)) })));
  }

  public setPublicThread(id: number, entries: IPublicThreadEntry[], etag: string): Promise<void> {
    return this._db.call(() => {
      const db = this._db;
      const row = this._row(id);
      const current = db.threadEtags[id] ?? 1;
      if (etag !== String(current)) {
        throw new AppError('conflict', 'The conversation was changed by somebody else.');
      }
      db.tables.publicThreads[id] = clone(entries);
      db.threadEtags[id] = current + 1;
      // The thread is a column of the ticket.
      this._touch(row);
    });
  }

  public listAttachments(id: number): Promise<IAttachment[]> {
    return this._db.call(() => {
      this._row(id);
      return clone(this._db.tables.ticketFiles[id] ?? []);
    });
  }

  public addAttachment(id: number, file: IFileUpload): Promise<IAttachment> {
    return this._db.call(() => {
      const row = this._row(id);
      const files = this._db.tables.ticketFiles[id] ?? [];
      if (files.some(item => sameText(item.fileName, file.fileName))) {
        throw new AppError('conflict', 'A file with this name exists.');
      }
      const stored = this._db.storeFile(`tickets/${id}`, file);
      this._db.tables.ticketFiles[id] = [...files, stored];
      row.hasAttachments = true;
      return clone(stored);
    });
  }

  public readAttachment(attachment: IAttachment): Promise<Blob> {
    return this._db.call(() => this._db.files[attachment.url] ?? new Blob([attachment.fileName], { type: 'text/plain' }));
  }

  public listRequesterChanges(id: number): Promise<IFieldChange[]> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      return clone(this._db.requesterChanges[id] ?? []);
    });
  }

  public getTrust(id: number): Promise<ITrustedFields> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      return { ...(this._db.trust[id] ?? ALL_TRUSTED) };
    });
  }

  private _touch(row: ITicket): void {
    row.etag = String(Number(row.etag) + 1);
    row.modifiedAt = this._db.now();
    row.modifiedBy = this._db.me;
  }

  /** What version history says in SharePoint. */
  private _judge(row: ITicket, before: ICopiedFields): void {
    const { trust, me } = this._db;
    const isStaffTicket = this._db.tables.people.some(person => sameText(person.email, row.createdBy.email) && person.roles.some(role => role !== 'requester'));
    if (!isStaffTicket) {
      const isFirstAssignment = Date.parse(this._db.now()) - Date.parse(row.createdAt) < CREATION_MS;
      trust[row.id] = nextTrust(trust[row.id] ?? ALL_TRUSTED, before, copiedFields(row), sameText(me.email, row.createdBy.email), isFirstAssignment);
    }
  }

  private _visible(): ITicket[] {
    const { isStaff, user, tables } = this._db;
    return isStaff ? tables.tickets : tables.tickets.filter(ticket => sameText(ticket.createdBy.email, user.email));
  }

  private _row(id: number): ITicket {
    const row = this._visible().find(ticket => ticket.id === id);
    if (!row) {
      throw new AppError('not_found', `Ticket ${id} was not found.`);
    }
    return row;
  }

  private _find(query: ITicketQuery): ITicket[] {
    const text = query.text?.trim();
    const found = this._visible().filter(ticket =>
      (!query.ids || query.ids.indexOf(ticket.id) >= 0)
      && (!query.statuses?.length || query.statuses.indexOf(ticket.status) >= 0)
      && (!query.priorities?.length || query.priorities.indexOf(ticket.priority) >= 0)
      && (!query.types?.length || query.types.indexOf(ticket.type) >= 0)
      && (!query.channels?.length || query.channels.indexOf(ticket.channel) >= 0)
      && (query.categoryId === undefined || ticket.categoryId === query.categoryId)
      && (query.subCategoryId === undefined || ticket.subCategoryId === query.subCategoryId)
      && (query.assignedTo === undefined
        || (query.assignedTo === null ? !ticket.assignedAgent : !!ticket.assignedAgent && sameText(ticket.assignedAgent.email, query.assignedTo)))
      && (query.isAssigned === undefined || !!ticket.assignedAgent === query.isAssigned)
      && (query.notAssignedTo === undefined || !sameText(ticket.assignedAgent?.email, query.notAssignedTo))
      && (query.requesterEmail === undefined || sameText(ticket.requester.email, query.requesterEmail))
      && (query.sourceTicketNumber === undefined || sameText(ticket.sourceTicketNumber, query.sourceTicketNumber))
      && inRange(ticket.createdAt, query.created)
      && inRange(ticket.dueAt, query.due)
      && inRange(ticket.resolvedAt, query.resolved)
      && inRange(ticket.closedAt, query.closed)
      && (query.isEscalated === undefined || ticket.isEscalated === query.isEscalated)
      && (query.isLinked === undefined || !!ticket.mergedIntoId === query.isLinked)
      && (query.mergedIntoId === undefined || ticket.mergedIntoId === query.mergedIntoId)
      && (!text || contains(ticket.title, text) || contains(ticket.requester.name, text) || contains(ticket.number, text)));
    const sortBy = query.sortBy ?? 'id';
    const descending = query.sortDescending ?? query.sortBy === undefined;
    return found.sort((a, b) => (compare(a, b, sortBy) || a.id - b.id) * (descending ? -1 : 1));
  }

  private _write(row: ITicket, fields: ITicketFields): void {
    const target = row as unknown as Record<string, unknown>;
    Object.keys(fields).forEach(key => {
      const value = (fields as Record<string, unknown>)[key];
      if (value === null) {
        delete target[key];
      } else if (value !== undefined) {
        target[key] = clone(value);
      }
    });
    if (fields.number) {
      row.isNumberStored = true;
    }
    if (fields.categoryId !== undefined) {
      row.categoryName = this._db.tables.categories.find(item => item.id === fields.categoryId)?.name ?? '';
    }
    if (fields.subCategoryId !== undefined) {
      row.subCategoryName = this._db.tables.subCategories.find(item => item.id === fields.subCategoryId)?.name ?? '';
    }
  }
}

function compare(a: ITicket, b: ITicket, field: NonNullable<ITicketQuery['sortBy']>): number {
  switch (field) {
    case 'id': return a.id - b.id;
    case 'priority': return TICKET_PRIORITIES.indexOf(a.priority) - TICKET_PRIORITIES.indexOf(b.priority);
    case 'status': return TICKET_STATUSES.indexOf(a.status) - TICKET_STATUSES.indexOf(b.status);
    case 'title': return a.title.localeCompare(b.title);
    default: {
      // Tickets without the date come last when the earliest is first.
      const first = a[field] ? Date.parse(a[field] as string) : Infinity;
      const second = b[field] ? Date.parse(b[field] as string) : Infinity;
      return first === second ? 0 : first < second ? -1 : 1;
    }
  }
}

export class MemoryTicketLinkStore implements ITicketLinkStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public query(query: ITicketLinkQuery): Promise<ITicketLink[]> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      return clone(this._db.tables.links.filter(link =>
        (!query.primaryIds || query.primaryIds.indexOf(link.primaryTicketId) >= 0)
        && (!query.linkedIds || (link.linkedTicketId !== undefined && query.linkedIds.indexOf(link.linkedTicketId) >= 0))
        && (query.isOpen === undefined || link.isOpen === query.isOpen)));
    });
  }

  public add(link: Omit<ITicketLink, 'id' | 'etag'>): Promise<ITicketLink> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      const row: ITicketLink = { ...clone(link), id: this._db.nextId('links', this._db.tables.links), etag: '1' };
      this._db.tables.links.push(row);
      return clone(row);
    });
  }

  public update(id: number, fields: Partial<Omit<ITicketLink, 'id' | 'etag'>>, etag: string): Promise<ITicketLink> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      const row = this._db.tables.links.find(link => link.id === id);
      if (!row) {
        throw new AppError('not_found', 'The link was not found.');
      }
      if (row.etag !== etag) {
        throw new AppError('conflict', 'The link was changed by another browser.');
      }
      Object.assign(row, clone(fields), { etag: String(Number(etag) + 1) });
      return clone(row);
    });
  }
}

/** Public replies ("comments") or internal notes ("notes"). */
export class MemoryCommentStore implements ICommentStore {
  public constructor(private readonly _db: MemoryDatabase, private readonly _table: 'comments' | 'notes') {}

  public listByTicket(ticketId: number): Promise<IStoredComment[]> {
    return this._db.call(() => clone(this._visible()
      .filter(comment => comment.ticketId === ticketId)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id - b.id)));
  }

  public listRecent(from: IsoDate, request: IPageRequest = {}): Promise<IPage<IStoredComment>> {
    return this._db.call(() => pageOf(this._visible().filter(comment => comment.at >= from).sort((a, b) => b.id - a.id), request));
  }

  public add(comment: INewComment): Promise<IStoredComment> {
    return this._db.call(() => {
      const db = this._db;
      db.demand(this._table === 'comments' ? db.has('requester') || db.isStaff : db.isStaff);
      const rows = db.tables[this._table];
      const row: IStoredComment = {
        id: db.nextId(this._table, rows),
        ticketId: comment.ticketId,
        html: comment.html,
        at: db.now(),
        by: db.me,
        isImportant: !!comment.isImportant,
        isUrgent: !!comment.isUrgent,
        copiedFrom: comment.copiedFrom,
        attachments: []
      };
      rows.push(row);
      return clone(row);
    });
  }

  public setFlags(commentId: number, flags: { isImportant?: boolean; isUrgent?: boolean }): Promise<IStoredComment> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      const row = this._visible().find(comment => comment.id === commentId);
      if (!row) {
        throw new AppError('not_found', 'The comment was not found.');
      }
      row.isImportant = flags.isImportant ?? row.isImportant;
      row.isUrgent = flags.isUrgent ?? row.isUrgent;
      return clone(row);
    });
  }

  public addAttachment(commentId: number, file: IFileUpload): Promise<IAttachment> {
    return this._db.call(() => {
      const row = this._visible().find(comment => comment.id === commentId);
      if (!row) {
        throw new AppError('not_found', 'The comment was not found.');
      }
      const stored = this._db.storeFile(`${this._table}/${commentId}`, file);
      row.attachments.push(stored);
      return clone(stored);
    });
  }

  private _visible(): IStoredComment[] {
    const { isStaff, user, tables } = this._db;
    if (this._table === 'notes') {
      this._db.demand(isStaff);
    }
    return isStaff ? tables[this._table] : tables[this._table].filter(comment => sameText(comment.by.email, user.email));
  }
}
