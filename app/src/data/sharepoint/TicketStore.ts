import {
  AppError, type IAttachment, type IFileUpload, type IPage, type IPerson, type IPublicThreadEntry, type ITicket, type ITicketQuery,
  SOURCE_CHANNELS, TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES
} from '../../domain';
import { ALL_TRUSTED } from '../../rules/provenance';
import { parseThread } from '../../rules/publicThread';
import type { IFieldChange, ITicketFields, ITicketStore, ITrustedFields } from '../contracts';
import {
  addAttachment, defined, etagOf, type IUserValue, optional, readAttachments, short, toChoice, toKnownPerson, toPerson, userColumns
} from './columns';
import { guard } from './errors';
import { and, anyOf, inRange, type IRow, isOneOf, type ISortOrder, ListReader, nothingLeft, text } from './ListReader';
import { LIST } from './listNames';
import { hasRight, RIGHT, type SharePointSite } from './SharePointSite';
import { findRequesterChanges, findTrust, type IVersionRow } from './ticketHistory';

interface ITicketRow extends IRow {
  Title: string | null;
  Description: string | null;
  Priority: string | null;
  Status: string | null;
  TicketType: string | null;
  RequesterEmail: string | null;
  Requester: IUserValue | null;
  AssignedAgent: IUserValue | null;
  Author: IUserValue;
  Editor: IUserValue | null;
  RaisedFor: IUserValue | null;
  RaisedForEmail: string | null;
  Department: { Id: number; CategoryName: string | null } | null;
  SubCategory: { Id: number; SubCategoryName: string | null } | null;
  Created: string;
  Modified: string;
  AssignedDate: string | null;
  InProgressDate: string | null;
  ResolvedDate: string | null;
  ClosedDate: string | null;
  SLADueDate: string | null;
  FirstReplyDue: string | null;
  FirstReplyDate: string | null;
  PendingSince: string | null;
  IsEscalated: boolean | null;
  ReopenCount: number | null;
  ResolutionNotes: string | null;
  SatisfactionScore: number | null;
  SatisfactionComment: string | null;
  SourceChannel: string | null;
  AIResolutionShown: boolean | null;
  AIResolutionText: string | null;
  MergedIntoTicketID: number | null;
  MergedTicketCount: number | null;
  TicketID0: string | null;
  ConvertToKB: string | null;
  SourceTicketNumber: string | null;
  Attachments: boolean;
}

const EXPAND = ['Requester', 'AssignedAgent', 'Author', 'Editor', 'RaisedFor', 'Department', 'SubCategory'];
const SELECT = [
  'Id', 'Title', 'Description', 'Priority', 'Status', 'TicketType', 'RequesterEmail', 'RaisedForEmail', 'Created', 'Modified', 'AssignedDate',
  'InProgressDate', 'ResolvedDate', 'ClosedDate', 'SLADueDate', 'FirstReplyDue', 'FirstReplyDate', 'PendingSince', 'IsEscalated', 'ReopenCount', 'ResolutionNotes',
  'SatisfactionScore', 'SatisfactionComment', 'SourceChannel', 'AIResolutionShown', 'AIResolutionText', 'MergedIntoTicketID',
  'MergedTicketCount', 'TicketID0', 'ConvertToKB', 'SourceTicketNumber', 'Attachments', 'Department/Id', 'Department/CategoryName',
  'SubCategory/Id', 'SubCategory/SubCategoryName', ...userColumns('Requester', 'AssignedAgent', 'Author', 'Editor', 'RaisedFor')
];
const KNOWLEDGE_DRAFT = ['Pending', 'Yes', 'No'] as const;
const THREADS_AT_ONCE = 100;

export class SharePointTicketStore implements ITicketStore {
  private readonly _reader: ListReader<ITicketRow>;
  private readonly _threads: ListReader<IRow & { PublicThread: string | null }>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.tickets, SELECT, EXPAND);
    this._threads = new ListReader(_site, LIST.tickets, ['Id', 'PublicThread']);
  }

  public query(query: ITicketQuery): Promise<IPage<ITicket>> {
    return guard(async () => {
      const filter = await this._filter(query);
      if (filter === undefined) {
        return { items: [] };
      }
      const order = sortOrder(query);
      const descending = query.sortDescending ?? query.sortBy === undefined;
      if (query.ids) {
        return this._pageOfIds(query, filter, order?.compare ?? ((a, b) => (a.Id - b.Id) * (descending ? -1 : 1)));
      }
      const page = order
        ? await this._reader.sortedPage({ filter }, query, order)
        : await this._reader.page({ filter }, query, descending);
      return { ...page, items: page.items.map(toTicket) };
    });
  }

  public count(query: ITicketQuery): Promise<number> {
    return guard(async () => {
      const filter = await this._filter(query);
      if (filter === undefined) {
        return 0;
      }
      return query.ids
        ? (await this._reader.byIds(query.ids, filter)).length
        // The filter for a text looks into the name of the requester, which must then be part of the request.
        : this._reader.count({ filter }, query.text?.trim() ? { select: ['Requester/Title'], expand: ['Requester'] } : { select: [] });
    });
  }

  public get(id: number): Promise<ITicket> {
    return guard(async () => toTicket(await this._reader.byId(id)));
  }

  public create(fields: ITicketFields): Promise<ITicket> {
    return guard(async () => {
      const list = await this._site.getList(LIST.tickets);
      const created = await list.items.add({ ...(await this._columns(fields)), CreatedDate: new Date().toISOString() }) as IRow;
      return toTicket(await this._reader.byId(created.Id));
    });
  }

  public update(id: number, fields: ITicketFields, etag?: string): Promise<ITicket> {
    return guard(async () => {
      const list = await this._site.getList(LIST.tickets);
      const columns = await this._columns(fields);
      if (Object.keys(columns).length > 0) {
        await list.items.getById(id).update(columns, etag || '*');
      }
      return toTicket(await this._reader.byId(id));
    });
  }

  public getPublicThread(id: number): Promise<{ entries: IPublicThreadEntry[]; etag: string }> {
    return guard(async () => {
      const row = await this._threads.byId(id);
      return { entries: parseThread(row.PublicThread ?? undefined), etag: etagOf(row) };
    });
  }

  public listPublicThreads(ids: number[]): Promise<{ ticketId: number; entries: IPublicThreadEntry[] }[]> {
    return guard(async () => (await this._threads.byIds(ids.slice(0, THREADS_AT_ONCE)))
      .map(row => ({ ticketId: row.Id, entries: parseThread(row.PublicThread ?? undefined) })));
  }

  public setPublicThread(id: number, entries: IPublicThreadEntry[], etag: string): Promise<void> {
    return guard(async () => {
      const list = await this._site.getList(LIST.tickets);
      await list.items.getById(id).update({ PublicThread: JSON.stringify(entries) }, etag);
    });
  }

  public listAttachments(id: number): Promise<IAttachment[]> {
    return guard(async () => readAttachments(this._site, (await this._site.getList(LIST.tickets)).items.getById(id)));
  }

  public addAttachment(id: number, file: IFileUpload): Promise<IAttachment> {
    return guard(async () => addAttachment(this._site, (await this._site.getList(LIST.tickets)).items.getById(id), file));
  }

  public readAttachment(attachment: IAttachment): Promise<Blob> {
    return guard(() => this._site.web.getFileByServerRelativePath(this._site.toPath(attachment.url)).getBlob());
  }

  public listRequesterChanges(id: number): Promise<IFieldChange[]> {
    return guard(async () => {
      const { creator, isStaff, versions } = await this._history(id);
      // Staff change these columns every day, also on tickets that they created themselves.
      return isStaff ? [] : findRequesterChanges(versions, creator);
    });
  }

  public getTrust(id: number): Promise<ITrustedFields> {
    return guard(async () => {
      const { creator, isStaff, versions } = await this._history(id);
      return isStaff ? { ...ALL_TRUSTED } : findTrust(versions, creator);
    });
  }

  private async _history(id: number): Promise<{ creator: IPerson; isStaff: boolean; versions: IVersionRow[] }> {
    const notes = (await this._site.getLists())[LIST.notes];
    if (!hasRight(notes?.rights, RIGHT.viewItems)) {
      throw new AppError('access_denied', 'Only staff can see the history of a ticket.');
    }
    const list = await this._site.getList(LIST.tickets);
    const [ticket, versions] = await Promise.all([
      this._reader.byId(id), list.items.getById(id).versions.top(200)() as unknown as Promise<IVersionRow[]>
    ]);
    const creator = toKnownPerson(ticket.Author);
    return { creator, versions, isStaff: await this._site.users.isStaff(creator.id) };
  }

  private async _pageOfIds(query: ITicketQuery, filter: string, compare: (a: ITicketRow, b: ITicketRow) => number): Promise<IPage<ITicket>> {
    const rows = (await this._reader.byIds(query.ids ?? [], filter)).sort(compare);
    const size = Math.max(1, query.pageSize ?? 50);
    const start = Number(/^pos:(\d+)$/.exec(query.cursor ?? '')?.[1] ?? 0);
    const end = start + size;
    return { items: rows.slice(start, end).map(toTicket), nextCursor: end < rows.length ? `pos:${end}` : undefined };
  }

  /** `undefined` when nothing can match. Indexed text, number, choice and date columns come first. */
  private async _filter(query: ITicketQuery): Promise<string | undefined> {
    const {
      ids: _ids, pageSize: _pageSize, cursor: _cursor, sortBy: _sortBy, sortDescending: _sortDescending, statuses, priorities, types, channels,
      categoryId, subCategoryId, assignedTo, notAssignedTo, isAssigned, requesterEmail, sourceTicketNumber, created, due, resolved, closed,
      isEscalated, mergedIntoId, isLinked, text: search, ...rest
    } = query;
    // A new filter in ITicketQuery fails here at compile time. Ignoring it would show too many tickets.
    nothingLeft(rest);
    const { users } = this._site;
    const [agent, otherAgent] = await Promise.all([
      assignedTo ? users.findByEmail(assignedTo) : undefined, notAssignedTo ? users.findByEmail(notAssignedTo) : undefined
    ]);
    if (assignedTo && !agent) {
      return undefined;
    }
    return and(
      sourceTicketNumber === undefined ? undefined : `SourceTicketNumber eq ${text(sourceTicketNumber)}`,
      requesterEmail === undefined ? undefined : `RequesterEmail eq ${text(requesterEmail)}`,
      mergedIntoId === undefined ? undefined : `MergedIntoTicketID eq ${mergedIntoId}`,
      statuses?.length ? isOneOf('Status', statuses) : undefined,
      inRange('SLADueDate', due),
      inRange('Created', created),
      inRange('ResolvedDate', resolved),
      inRange('ClosedDate', closed),
      // An index on a person or lookup column does not help SharePoint in a large list, so these come later.
      agent && `AssignedAgentId eq ${agent.id}`,
      assignedTo === null || isAssigned === false ? 'AssignedAgentId eq null' : undefined,
      isAssigned ? 'AssignedAgentId ne null' : undefined,
      otherAgent && `AssignedAgentId ne ${otherAgent.id} or AssignedAgentId eq null`,
      categoryId === undefined ? undefined : `DepartmentId eq ${categoryId}`,
      subCategoryId === undefined ? undefined : `SubCategoryId eq ${subCategoryId}`,
      priorities?.length ? isOneOf('Priority', priorities) : undefined,
      types?.length ? isOneOf('TicketType', types) : undefined,
      channels?.length ? isOneOf('SourceChannel', channels) : undefined,
      isEscalated === undefined ? undefined : isEscalated ? 'IsEscalated eq 1' : 'IsEscalated eq 0 or IsEscalated eq null',
      isLinked === undefined ? undefined : `MergedIntoTicketID ${isLinked ? 'ne' : 'eq'} null`,
      textFilter(search)
    );
  }

  private async _columns(fields: ITicketFields): Promise<Record<string, unknown>> {
    const { users } = this._site;
    const id = (person: ITicketFields['requester'] | null): Promise<number | null> | undefined =>
      (person === undefined ? undefined : person === null ? Promise.resolve(null) : users.idOf(person));
    const [requester, agent, raisedFor] = await Promise.all([id(fields.requester), id(fields.assignedAgent), id(fields.raisedFor)]);
    return defined({
      Title: fields.title,
      Description: fields.descriptionHtml,
      Priority: fields.priority,
      Status: fields.status,
      TicketType: fields.type,
      RequesterId: requester,
      RequesterEmail: fields.requester?.email,
      AssignedAgentId: agent,
      RaisedForId: raisedFor,
      RaisedForEmail: fields.raisedFor === null ? null : fields.raisedFor?.email,
      DepartmentId: fields.categoryId,
      SubCategoryId: fields.subCategoryId,
      SLADueDate: fields.dueAt,
      FirstReplyDue: fields.firstReplyDueAt,
      FirstReplyDate: fields.firstReplyAt,
      PendingSince: fields.pendingSince,
      AssignedDate: fields.assignedAt,
      InProgressDate: fields.inProgressAt,
      ResolvedDate: fields.resolvedAt,
      ClosedDate: fields.closedAt,
      IsEscalated: fields.isEscalated,
      ReopenCount: fields.reopenCount,
      ResolutionNotes: fields.resolutionHtml,
      SatisfactionScore: fields.satisfactionScore,
      SatisfactionComment: fields.satisfactionComment,
      SourceChannel: fields.channel,
      AIResolutionShown: fields.aiAnswerShown,
      AIResolutionText: fields.aiAnswerText,
      MergedIntoTicketID: fields.mergedIntoId,
      MergedTicketCount: fields.mergedCount,
      TicketID0: fields.number,
      ConvertToKB: fields.knowledgeDraft,
      SourceTicketNumber: fields.sourceTicketNumber === undefined ? undefined : short(fields.sourceTicketNumber)
    });
  }
}

function textFilter(value: string | undefined): string | undefined {
  const search = value?.trim();
  if (!search) {
    return undefined;
  }
  const number = /^(?:hd-)?(\d{1,9})$/i.exec(search);
  return anyOf([
    ...['Title', 'Requester/Title', 'TicketID0'].map(column => `substringof(${text(search)},${column})`),
    ...(number ? [`Id eq ${Number(number[1])}`] : [])
  ]);
}

function toTicket(row: ITicketRow): ITicket {
  const requester = toPerson(row.Requester) ?? toKnownPerson(row.Author);
  return {
    id: row.Id,
    number: `HD-${row.Id}`,
    isNumberStored: !!row.TicketID0,
    etag: etagOf(row),
    title: row.Title ?? '',
    descriptionHtml: row.Description ?? '',
    priority: toChoice(row.Priority, TICKET_PRIORITIES, 'Medium'),
    status: toChoice(row.Status, TICKET_STATUSES, 'New'),
    type: toChoice(row.TicketType, TICKET_TYPES, 'Incident'),
    requester: requester.email ? requester : { ...requester, email: row.RequesterEmail ?? '' },
    createdBy: toKnownPerson(row.Author),
    assignedAgent: toPerson(row.AssignedAgent),
    categoryId: row.Department?.Id || undefined,
    categoryName: row.Department?.CategoryName ?? '',
    subCategoryId: row.SubCategory?.Id || undefined,
    subCategoryName: row.SubCategory?.SubCategoryName ?? '',
    createdAt: row.Created,
    modifiedAt: row.Modified,
    modifiedBy: toPerson(row.Editor),
    assignedAt: optional(row.AssignedDate),
    inProgressAt: optional(row.InProgressDate),
    resolvedAt: optional(row.ResolvedDate),
    closedAt: optional(row.ClosedDate),
    dueAt: optional(row.SLADueDate),
    firstReplyDueAt: optional(row.FirstReplyDue),
    firstReplyAt: optional(row.FirstReplyDate),
    pendingSince: optional(row.PendingSince),
    isEscalated: !!row.IsEscalated,
    reopenCount: row.ReopenCount ?? 0,
    resolutionHtml: row.ResolutionNotes ?? '',
    satisfactionScore: optional(row.SatisfactionScore),
    satisfactionComment: row.SatisfactionComment ?? '',
    channel: toChoice(row.SourceChannel, SOURCE_CHANNELS, 'Portal'),
    aiAnswerShown: !!row.AIResolutionShown,
    aiAnswerText: row.AIResolutionText ?? '',
    mergedIntoId: row.MergedIntoTicketID || undefined,
    mergedCount: row.MergedTicketCount ?? 0,
    knowledgeDraft: KNOWLEDGE_DRAFT.find(value => value === row.ConvertToKB),
    raisedFor: toPerson(row.RaisedFor),
    sourceTicketNumber: optional(row.SourceTicketNumber),
    hasAttachments: !!row.Attachments
  };
}

// Orders other than the newest first -----------------------------------------------------------------------------------

type SortColumn = 'SLADueDate' | 'Modified' | 'Priority' | 'Status' | 'Title';
const SORT_COLUMNS: Partial<Record<NonNullable<ITicketQuery['sortBy']>, SortColumn>> = {
  dueAt: 'SLADueDate', modifiedAt: 'Modified', priority: 'Priority', status: 'Status', title: 'Title'
};

/** `undefined` for the ID and for the time of creation, which grow together. */
function sortOrder(query: ITicketQuery): ISortOrder<ITicketRow> | undefined {
  const column = query.sortBy && SORT_COLUMNS[query.sortBy];
  if (!column) {
    return undefined;
  }
  const direction = query.sortDescending ? -1 : 1;
  const hasText = !!query.text?.trim();
  return {
    name: `${column}:${direction}`,
    select: hasText ? [column, 'Requester/Title'] : [column],
    expand: hasText ? ['Requester'] : [],
    compare: (a, b) => (compareColumn(a, b, column) || a.Id - b.Id) * direction
  };
}

function compareColumn(a: ITicketRow, b: ITicketRow, column: SortColumn): number {
  switch (column) {
    case 'Priority': return TICKET_PRIORITIES.indexOf(a.Priority as never) - TICKET_PRIORITIES.indexOf(b.Priority as never);
    case 'Status': return TICKET_STATUSES.indexOf(a.Status as never) - TICKET_STATUSES.indexOf(b.Status as never);
    case 'Title': return (a.Title ?? '').localeCompare(b.Title ?? '');
    default: {
      // Tickets without the date come last when the earliest is first.
      const first = a[column] ? Date.parse(a[column] as string) : Infinity;
      const second = b[column] ? Date.parse(b[column] as string) : Infinity;
      return first === second ? 0 : first < second ? -1 : 1;
    }
  }
}
