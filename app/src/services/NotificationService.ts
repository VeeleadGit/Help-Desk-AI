import type { INotification, IPage, IPageRequest, IPerson, IUserStateMap, RequesterNews, Role } from '../domain';
import { standardMessages } from '../loc';
import { type INotifiedArticle, type Occurrence, planNotifications, requesterBell, sameEmail } from '../rules';
import type { INotificationService } from './contracts';
import { type MailedTicket, Mailer } from './Mailer';
import { logProblem, readAll, type ServiceContext } from './ServiceContext';

/** How far back the bell looks. */
const BELL_DAYS = 30;
const MAX_THREADS = 100;
/** Read marks of single role messages that are kept; older ones are covered by `lastReadAt`. */
const MAX_READ_IDS = 200;
const MARK_LIMIT = 1000;
const DAY = 86400000;

export class NotificationService implements INotificationService {
  public constructor(private readonly _context: ServiceContext, private readonly _mailer: Mailer = new Mailer(_context)) {}

  public get canSendEmail(): boolean {
    return this._mailer.isAvailable;
  }

  public sendTestEmail(): Promise<string> {
    return this._mailer.sendTest();
  }

  public tellRequester(ticket: MailedTicket, news: RequesterNews): Promise<void> {
    return this._mailer.toRequester(ticket, news);
  }

  public retryEmails(): Promise<number> {
    return this._mailer.retry();
  }

  public async notify(occurrence: Occurrence): Promise<void> {
    try {
      const [actor, settings] = await Promise.all([this._context.getActor(), this._context.getSetting('notification_rules')]);
      const article = 'article' in occurrence ? (occurrence.article as INotifiedArticle & { key?: string }) : undefined;
      const rows = planNotifications(occurrence, { actor, settings, texts: standardMessages() });
      const results = await Promise.allSettled(rows.map(row => this._context.data.notifications.add({
        event: row.event,
        message: row.message,
        ticketId: row.ticketId,
        articleKey: article?.key,
        recipient: 'person' in row.recipient ? { person: row.recipient.person as IPerson } : row.recipient
      })));
      // Not awaited: the user does not wait for Microsoft Graph.
      this._mailer.toStaff(rows).catch(() => undefined);
      results.forEach(result => {
        if (result.status === 'rejected') {
          logProblem('Write notification', result.reason);
        }
      });
    } catch (error) {
      // The ticket is already saved: a missing message must not look like a failed action.
      logProblem('Prepare notification', error);
    }
  }

  public async list(role: Role, request: IPageRequest = {}): Promise<IPage<INotification>> {
    const [{ person }, bell] = await Promise.all([this._context.getUser(), this._readBell()]);
    if (role === 'requester') {
      return this._listForRequester(person, bell, request);
    }
    const from = new Date(this._context.now().getTime() - BELL_DAYS * DAY).toISOString();
    const [page, staff] = await Promise.all([
      this._context.data.notifications.list(person.email, [role], { ...request, from }),
      // Everybody may add a row to the list, so the reader sees who wrote it (security test, D3).
      this._context.getKnownStaff().catch(error => {
        logProblem('Read staff', error);
        return undefined;
      })
    ]);
    return {
      nextCursor: page.nextCursor,
      items: page.items
        .filter(item => !item.toRole || item.byEmail?.toLowerCase() !== person.email.toLowerCase())
        .map(item => ({
          ...item,
          isRead: item.toRole ? isMarked(item, bell, role) : item.isRead,
          isFromStaff: !item.byEmail || !staff ? undefined : staff.some(member => sameEmail(member.email, item.byEmail))
        }))
    };
  }

  public async countUnread(role: Role): Promise<number> {
    return (await this.list(role, { pageSize: 100 })).items.filter(item => !item.isRead).length;
  }

  public async markRead(role: Role, notifications: INotification[]): Promise<void> {
    const unread = notifications.filter(item => !item.isRead);
    if (unread.length === 0) {
      return;
    }
    // Rows for one person have their own mark; rows for a role and the requester's list are marked per reader.
    const own = role === 'requester' ? [] : unread.filter(item => !item.toRole).map(item => item.id);
    const shared = unread.filter(item => own.indexOf(item.id) < 0).map(item => item.id);
    if (own.length > 0) {
      await this._context.data.notifications.markRead(own);
    }
    if (shared.length > 0) {
      const bell = await this._readBell();
      const readIds = bell.readIds.filter(id => shared.indexOf(id) < 0).concat(shared).slice(-MAX_READ_IDS);
      await this._context.data.userState.write('bell', { ...bell, readIds });
    }
  }

  public async markAllRead(role: Role): Promise<void> {
    const { items } = await readAll(request => this.list(role, request), MARK_LIMIT);
    await this.markRead(role, items.filter(item => !item.toRole && role !== 'requester'));
    if (role === 'requester' || items.some(item => item.toRole)) {
      const bell = await this._readBell();
      await this._context.data.userState.write('bell', { ...bell, lastReadAt: { ...bell.lastReadAt, [role]: this._context.now().toISOString() } });
    }
  }

  private async _readBell(): Promise<IUserStateMap['bell']> {
    const stored = await this._context.data.userState.read('bell');
    return { lastReadAt: readTimes(stored?.lastReadAt), readIds: Array.isArray(stored?.readIds) ? stored.readIds : [] };
  }

  /** Requesters cannot read the notification list, so their messages come from the public thread of their own tickets. */
  private async _listForRequester(person: IPerson, bell: IUserStateMap['bell'], request: IPageRequest): Promise<IPage<INotification>> {
    const { data } = this._context;
    const [tickets, settings] = await Promise.all([
      data.tickets.query({ requesterEmail: person.email, sortBy: 'modifiedAt', sortDescending: true, pageSize: MAX_THREADS }),
      this._context.getSetting('notification_rules')
    ]);
    if (tickets.items.length === 0) {
      return { items: [] };
    }
    const threads = await data.tickets.listPublicThreads(tickets.items.map(ticket => ticket.id));
    const from = this._context.now().getTime() - BELL_DAYS * DAY;
    const numbers = new Map(tickets.items.map(ticket => [ticket.id, ticket.number]));
    const items = requesterBell(
      threads.map(thread => ({ id: thread.ticketId, thread: thread.entries.filter(entry => Date.parse(entry.at) >= from) })),
      { lastReadAt: bell.lastReadAt?.requester, readIds: bell.readIds },
      event => settings.rules[event].active
    ).map((item): INotification => ({
      id: item.id,
      event: item.event,
      message: `${numbers.get(item.ticketId) ?? ''}, ${item.by}`,
      createdAt: item.at,
      isRead: item.isRead,
      ticketId: item.ticketId
    }));
    const start = Number(request.cursor ?? 0);
    const end = start + (request.pageSize ?? 50);
    return { items: items.slice(start, end), nextCursor: end < items.length ? String(end) : undefined };
  }
}

/** Older entries hold one time for all roles. */
function readTimes(stored: unknown): Partial<Record<Role, string>> {
  if (typeof stored === 'string') {
    return { requester: stored, agent: stored, supervisor: stored };
  }
  return stored && typeof stored === 'object' ? stored : {};
}

function isMarked(item: INotification, bell: IUserStateMap['bell'], role: Role): boolean {
  const lastReadAt = bell.lastReadAt?.[role];
  return (!!lastReadAt && item.createdAt <= lastReadAt) || bell.readIds.indexOf(item.id) >= 0;
}

