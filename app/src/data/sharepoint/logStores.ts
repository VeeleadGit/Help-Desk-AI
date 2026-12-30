import {
  AI_SESSION_OUTCOMES, AUDIT_ACTIONS, type IAiSession, type IAiSessionInput, type IAiSessionQuery, type IAuditEntry, type IAuditQuery,
  type INewAuditEntry, type INewNotification, type INotification, type IPage, type IPageRequest, type IPerson, type IsoDate, NOTIFICATION_EVENTS, type Role
} from '../../domain';
import { samePerson } from '../../rules/text';
import type { IAiLogStore, IAuditStore, INotificationStore } from '../contracts';
import { defined, type IUserValue, optional, short, toChoice, toKnownPerson, userColumns } from './columns';
import { guard } from './errors';
import { and, anyOf, inRange, type IRow, isOneOf, ListReader, nothingLeft, text } from './ListReader';
import { LIST } from './listNames';
import type { SharePointSite } from './SharePointSite';

// Notifications --------------------------------------------------------------------------------------------------------

interface INotificationRow extends IRow {
  NotificationType: string | null;
  Message: string | null;
  RecipientEmail: string | null;
  HD_Role: string | null;
  IsRead: boolean | null;
  Created: string;
  TicketRef: number | null;
  KBArticleKey: string | null;
  Author: IUserValue;
}

const ROLE_VALUES: Record<Role, string> = { requester: 'Requester', agent: 'Agent', supervisor: 'Supervisor' };

export class SharePointNotificationStore implements INotificationStore {
  private readonly _reader: ListReader<INotificationRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.notifications, [
      'Id', 'NotificationType', 'Message', 'RecipientEmail', 'HD_Role', 'IsRead', 'Created', 'TicketRef', 'KBArticleKey', ...userColumns('Author')
    ], ['Author']);
  }

  public list(recipientEmail: string, roles: Role[], request: IPageRequest & { from?: IsoDate }): Promise<IPage<INotification>> {
    return guard(async () => {
      const forRoles = roles.length > 0 ? `RecipientEmail eq null and (${isOneOf('HD_Role', roles.map(role => ROLE_VALUES[role]))})` : undefined;
      const page = await this._reader.page({
        filter: and(inRange('Created', { from: request.from }), anyOf([`RecipientEmail eq ${text(recipientEmail)}`, ...(forRoles ? [`(${forRoles})`] : [])]))
      }, request);
      return { ...page, items: page.items.map(toNotification) };
    });
  }

  public add(notification: INewNotification): Promise<void> {
    return guard(async () => {
      const { recipient } = notification;
      const { items } = await this._site.getList(LIST.notifications);
      await items.add(defined({
        Title: short(notification.event),
        NotificationType: notification.event,
        Message: notification.message,
        Recipient: 'person' in recipient ? short(recipient.person.name) : ROLE_VALUES[recipient.role],
        RecipientEmail: 'person' in recipient ? recipient.person.email : undefined,
        HD_Role: 'role' in recipient ? ROLE_VALUES[recipient.role] : undefined,
        TicketIDId: notification.ticketId,
        TicketRef: notification.ticketId,
        KBArticleKey: notification.articleKey,
        IsRead: false,
        CreatedDate: new Date().toISOString()
      }));
    });
  }

  public markRead(ids: string[]): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.notifications);
      const rows = await this._reader.byIds(ids.map(Number), 'RecipientEmail ne null');
      for (const row of rows.filter(item => !item.IsRead)) {
        await items.getById(row.Id).update({ IsRead: true });
      }
    });
  }

  public exists(ticketId: number, event: INotification['event'], from: IsoDate, writtenBy: IPerson[]): Promise<boolean> {
    return guard(async () => (await this._reader.page({
      filter: and(`TicketRef eq ${ticketId}`, `NotificationType eq ${text(event)}`, inRange('Created', { from })),
      // Compared here: a filter that names every member of staff would become too long for SharePoint.
      matches: row => writtenBy.some(person => samePerson(person, toKnownPerson(row.Author)))
    }, { pageSize: 1 })).items.length > 0);
  }
}

function toNotification(row: INotificationRow): INotification {
  return {
    id: String(row.Id),
    event: toChoice(row.NotificationType, NOTIFICATION_EVENTS, 'Reply'),
    message: row.Message ?? '',
    createdAt: row.Created,
    isRead: !!row.IsRead,
    ticketId: row.TicketRef || undefined,
    articleKey: optional(row.KBArticleKey),
    byEmail: optional(row.Author?.EMail),
    byName: optional(row.Author?.Title),
    toRole: row.RecipientEmail ? undefined : (Object.keys(ROLE_VALUES) as Role[]).find(role => ROLE_VALUES[role] === row.HD_Role)
  };
}

// Audit log ------------------------------------------------------------------------------------------------------------

interface IAuditRow extends IRow {
  Title: string | null;
  Action: string;
  OldValue: string | null;
  NewValue: string | null;
  ActionDetails: string | null;
  Created: string;
  Author: IUserValue;
  TicketRef: number | null;
  KBArticleId: number | null;
  KBArticleKey: string | null;
}

export class SharePointAuditStore implements IAuditStore {
  private readonly _reader: ListReader<IAuditRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.audit, [
      'Id', 'Title', 'Action', 'OldValue', 'NewValue', 'ActionDetails', 'Created', 'TicketRef', 'KBArticleId', 'KBArticleKey', ...userColumns('Author')
    ], ['Author']);
  }

  public query(query: IAuditQuery): Promise<IPage<IAuditEntry>> {
    return guard(async () => {
      const {
        pageSize: _pageSize, cursor: _cursor, range: _range, actions: _actions, ticketId: _ticketId, articleId: _articleId, articleKey: _articleKey,
        byEmail: _byEmail, text: _text, ...rest
      } = query;
      nothingLeft(rest);
      const author = query.byEmail === undefined ? undefined : await this._site.users.findByEmail(query.byEmail);
      if (query.byEmail !== undefined && !author) {
        return { items: [] };
      }
      const search = query.text?.trim().toLowerCase();
      const page = await this._reader.page({
        filter: and(
          query.ticketId === undefined ? undefined : `TicketRef eq ${query.ticketId}`,
          query.articleId === undefined ? undefined : `KBArticleId eq ${query.articleId}`,
          query.articleKey === undefined ? undefined : `KBArticleKey eq ${text(query.articleKey)}`,
          inRange('Created', query.range),
          author && `AuthorId eq ${author.id}`,
          query.actions?.length ? isOneOf('Action', query.actions) : undefined
        ),
        // SharePoint cannot filter the details, a text with several lines, so the browser compares all four columns.
        matches: search
          ? row => `${row.Title ?? ''} ${row.ActionDetails ?? ''} ${row.OldValue ?? ''} ${row.NewValue ?? ''}`.toLowerCase().indexOf(search) >= 0
          : undefined
      }, query);
      return { ...page, items: page.items.map(toAuditEntry) };
    });
  }

  public add(entry: INewAuditEntry): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.audit);
      const isLong = [entry.oldValue, entry.newValue].some(value => (value ?? '').length > 255);
      await items.add(defined({
        Title: short(entry.title),
        Action: entry.action,
        OldValue: entry.oldValue === undefined ? undefined : short(entry.oldValue),
        NewValue: entry.newValue === undefined ? undefined : short(entry.newValue),
        // The two value columns take 255 characters; a long value is kept in full in the details.
        ActionDetails: isLong
          ? [entry.details, entry.oldValue, entry.newValue].filter(Boolean).join('\n')
          : entry.details,
        ActionDate: new Date().toISOString(),
        ActionById: await this._site.getCurrentUserId(),
        TicketId: entry.ticketId,
        TicketRef: entry.ticketId,
        KBArticleId: entry.articleId,
        KBArticleKey: entry.articleKey
      }));
    });
  }
}

function toAuditEntry(row: IAuditRow): IAuditEntry {
  return {
    id: row.Id,
    action: toChoice(row.Action, AUDIT_ACTIONS, 'FieldChanged'),
    title: row.Title ?? '',
    oldValue: optional(row.OldValue),
    newValue: optional(row.NewValue),
    details: optional(row.ActionDetails),
    ticketId: row.TicketRef || undefined,
    articleId: row.KBArticleId || undefined,
    articleKey: optional(row.KBArticleKey),
    at: row.Created,
    by: toKnownPerson(row.Author)
  };
}

// Session log of the assistant -----------------------------------------------------------------------------------------

interface IAiSessionRow extends IRow {
  SessionId: string | null;
  QueryText: string | null;
  AISummary: string | null;
  Outcome: string | null;
  Reason: string | null;
  RequestId: string | null;
  TicketNumber: string | null;
  Created: string;
  EndedAt: string | null;
  Author: IUserValue;
}

export class SharePointAiLogStore implements IAiLogStore {
  private readonly _reader: ListReader<IAiSessionRow>;
  private readonly _texts: ListReader<IRow & Pick<IAiSessionRow, 'QueryText' | 'AISummary'>>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.aiLog, [
      'Id', 'SessionId', 'QueryText', 'AISummary', 'Outcome', 'Reason', 'RequestId', 'TicketNumber', 'Created', 'EndedAt', ...userColumns('Author')
    ], ['Author']);
    this._texts = new ListReader(_site, LIST.aiLog, ['Id', 'QueryText', 'AISummary']);
  }

  public save(session: IAiSessionInput): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.aiLog);
      const me = await this._site.getCurrentUserId();
      const now = new Date().toISOString();
      const columns = defined({
        Outcome: session.outcome,
        WasHelpful: session.outcome === 'solved' ? true : session.outcome === 'not_helpful' || session.outcome === 'reported_harmful' ? false : undefined,
        QueryText: session.question,
        AISummary: session.answer,
        Reason: session.reason === undefined ? undefined : short(session.reason),
        RequestId: session.requestId,
        TicketNumber: session.ticketNumber,
        EndedAt: session.outcome === 'open' ? null : now
      });
      const [row] = await this._reader.all({ filter: and(`SessionId eq ${text(session.sessionId)}`, `AuthorId eq ${me}`) });
      if (row) {
        await items.getById(row.Id).update(columns);
      } else {
        await items.add({ Title: short(session.sessionId), SessionId: short(session.sessionId), RequesterId: me, QueryDate: now, ...columns });
      }
    });
  }

  public query(query: IAiSessionQuery): Promise<IPage<IAiSession>> {
    return guard(async () => {
      const page = await this._reader.page({
        filter: and(inRange('Created', query.range), query.outcomes?.length ? isOneOf('Outcome', query.outcomes) : undefined)
      }, query);
      return { ...page, items: page.items.map(toSession) };
    });
  }

  public clearTextBefore(date: IsoDate): Promise<number> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.aiLog);
      const old = await this._texts.all({ filter: `Created lt datetime${text(new Date(date).toISOString())}`, matches: row => !!row.QueryText || !!row.AISummary });
      for (const row of old) {
        await items.getById(row.Id).update({ QueryText: null, AISummary: null });
      }
      return old.length;
    });
  }
}

function toSession(row: IAiSessionRow): IAiSession {
  return {
    id: row.Id,
    sessionId: row.SessionId ?? '',
    requester: toKnownPerson(row.Author),
    startedAt: row.Created,
    endedAt: optional(row.EndedAt),
    outcome: toChoice(row.Outcome, AI_SESSION_OUTCOMES, 'open'),
    question: row.QueryText ?? '',
    answer: row.AISummary ?? '',
    reason: row.Reason ?? '',
    requestId: row.RequestId ?? '',
    ticketNumber: row.TicketNumber ?? ''
  };
}
