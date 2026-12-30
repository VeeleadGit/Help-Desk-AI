import { type AppSettingValues, type IEmailEntry,
  type AiConnectionKey, AppError, type IAgent, type IAiSession, type IAiSessionInput, type IAiSessionQuery,
  type IAuditEntry, type IAuditQuery, type ICategory, type IDocumentContent, type IErrorEntry, type IInspectedSite, type IKnowledgeSource, type INewAuditEntry, type INewErrorEntry, type INewNotification, type INotification,
  type IPage, type IPageRequest, type IPerson, type ISettingsMap, type ISourceDocument, type ISubCategory,
  type IUserStateMap, type IsoDate, type Role, type SettingKey, type UserStateKey
} from '../../domain';
import type {
  IAiConnectionStore, IAiTarget, IAppSettingsStore, IAiLogStore, IAuditStore, IEmailLogStore, IErrorLogStore, IIdentityStore, INotificationStore,
  IReferenceStore, ISettingsStore, ISiteFinder, ISiteInfo, IUserStateStore
} from '../contracts';
import type { MemoryDatabase } from './MemoryDatabase';
import { clone, contains, inRange, pageOf, sameText } from './paging';
import type { ISeedDocument } from './seed';

export class MemoryReferenceStore implements IReferenceStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public listCategories(): Promise<ICategory[]> {
    return this._list('categories', (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }
  public saveCategory(category: ICategory): Promise<ICategory> {
    return this._save('categories', {
      ...category, agents: category.agents.map((entry, index) => ({ ...entry, rowId: entry.rowId || category.id * 1000 + index + 1 }))
    });
  }
  public deleteCategory(id: number): Promise<void> {
    return this._delete('categories', id);
  }
  public listSubCategories(): Promise<ISubCategory[]> {
    return this._list('subCategories', (a, b) => a.name.localeCompare(b.name));
  }
  public saveSubCategory(subCategory: ISubCategory): Promise<ISubCategory> {
    return this._save('subCategories', subCategory);
  }
  public deleteSubCategory(id: number): Promise<void> {
    return this._delete('subCategories', id);
  }
  public listAgents(): Promise<IAgent[]> {
    return this._list('agents', (a, b) => a.person.name.localeCompare(b.person.name));
  }
  public saveAgent(agent: IAgent): Promise<IAgent> {
    return this._save('agents', agent);
  }
  public deleteAgent(id: number): Promise<void> {
    return this._delete('agents', id);
  }
  private _rows<T extends { id: number }>(table: 'categories' | 'subCategories' | 'agents'): T[] {
    return this._db.tables[table] as unknown as T[];
  }

  private _list<T extends { id: number }>(
    table: 'categories' | 'subCategories' | 'agents', compare: (a: T, b: T) => number
  ): Promise<T[]> {
    return this._db.call(() => clone([...this._rows<T>(table)].sort(compare)));
  }

  private _save<T extends { id: number }>(table: 'categories' | 'subCategories' | 'agents', item: T): Promise<T> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const rows = this._rows<T>(table);
      const index = rows.findIndex(row => row.id === item.id);
      if (index >= 0) {
        rows[index] = clone(item);
        return clone(item);
      }
      if (item.id !== 0) {
        throw new AppError('not_found', 'The entry was not found.');
      }
      const added = { ...clone(item), id: this._db.nextId(table, rows) };
      rows.push(added);
      return clone(added);
    });
  }

  private _delete(table: 'categories' | 'subCategories' | 'agents', id: number): Promise<void> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const rows = this._rows(table);
      const index = rows.findIndex(row => row.id === id);
      if (index < 0) {
        throw new AppError('not_found', 'The entry was not found.');
      }
      rows.splice(index, 1);
    });
  }
}

export class MemorySettingsStore implements ISettingsStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public read<K extends SettingKey>(key: K): Promise<Partial<ISettingsMap[K]> | undefined> {
    return this._db.call(() => clone(this._db.tables.settings[key]) as Partial<ISettingsMap[K]> | undefined);
  }

  public write<K extends SettingKey>(key: K, value: ISettingsMap[K]): Promise<void> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      this._db.tables.settings[key] = clone(value) as Partial<ISettingsMap>[K];
    });
  }
}

export class MemoryNotificationStore implements INotificationStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public list(recipientEmail: string, roles: Role[], request: IPageRequest & { from?: IsoDate }): Promise<IPage<INotification>> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      const rows = this._db.tables.notifications
        .filter(row => (row.toRole ? roles.indexOf(row.toRole) >= 0 : sameText(row.recipientEmail, recipientEmail))
          && (!request.from || row.createdAt >= request.from))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id));
      const page = pageOf(rows, request);
      return { ...page, items: page.items.map(({ recipientEmail: _email, ...row }) => row) };
    });
  }

  public add(notification: INewNotification): Promise<void> {
    return this._db.call(() => {
      const rows = this._db.tables.notifications;
      const { recipient, ...values } = notification;
      rows.push({
        ...values,
        id: String(this._db.nextId('notifications', rows.map(row => ({ id: Number(row.id) || 0 })))),
        createdAt: this._db.now(),
        isRead: false,
        byEmail: this._db.user.email,
        byName: this._db.user.name,
        recipientEmail: 'person' in recipient ? recipient.person.email : '',
        toRole: 'role' in recipient ? recipient.role : undefined
      });
    });
  }

  public markRead(ids: string[]): Promise<void> {
    return this._db.call(() => {
      this._db.tables.notifications
        .filter(row => !row.toRole && ids.indexOf(row.id) >= 0)
        .forEach(row => { row.isRead = true; });
    });
  }

  public exists(ticketId: number, event: INotification['event'], from: IsoDate, writtenBy: IPerson[]): Promise<boolean> {
    return this._db.call(() => this._db.tables.notifications.some(row =>
      row.ticketId === ticketId && row.event === event && row.createdAt >= from && writtenBy.some(person => sameText(person.email, row.byEmail))));
  }
}

export class MemoryAuditStore implements IAuditStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public query(query: IAuditQuery): Promise<IPage<IAuditEntry>> {
    return this._db.call(() => {
      const { isStaff, user, tables } = this._db;
      const text = query.text?.trim();
      return pageOf(tables.audit
        .filter(entry => (isStaff || sameText(entry.by.email, user.email))
          && inRange(entry.at, query.range)
          && (!query.actions?.length || query.actions.indexOf(entry.action) >= 0)
          && (query.ticketId === undefined || entry.ticketId === query.ticketId)
          && (query.articleId === undefined || entry.articleId === query.articleId)
          && (query.articleKey === undefined || entry.articleKey === query.articleKey)
          && (query.byEmail === undefined || sameText(entry.by.email, query.byEmail))
          && (!text || contains(`${entry.title} ${entry.details ?? ''} ${entry.oldValue ?? ''} ${entry.newValue ?? ''}`, text)))
        .sort((a, b) => b.id - a.id), query);
    });
  }

  public add(entry: INewAuditEntry): Promise<void> {
    return this._db.call(() => {
      const rows = this._db.tables.audit;
      rows.push({ ...clone(entry), id: this._db.nextId('audit', rows), at: this._db.now(), by: this._db.me });
    });
  }
}

export class MemoryAiLogStore implements IAiLogStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public save(session: IAiSessionInput): Promise<void> {
    return this._db.call(() => {
      const rows = this._db.tables.aiSessions;
      let row = this._visible().find(item => item.sessionId === session.sessionId);
      if (!row) {
        row = {
          id: this._db.nextId('aiSessions', rows), sessionId: session.sessionId, requester: this._db.me, startedAt: this._db.now(),
          outcome: 'open', question: '', answer: '', reason: '', requestId: '', ticketNumber: ''
        };
        rows.push(row);
      }
      row.outcome = session.outcome;
      row.question = session.question ?? row.question;
      row.answer = session.answer ?? row.answer;
      row.reason = session.reason ?? row.reason;
      row.requestId = session.requestId ?? row.requestId;
      row.ticketNumber = session.ticketNumber ?? row.ticketNumber;
      row.endedAt = session.outcome === 'open' ? undefined : this._db.now();
    });
  }

  public query(query: IAiSessionQuery): Promise<IPage<IAiSession>> {
    return this._db.call(() => pageOf(this._visible()
      .filter(row => inRange(row.startedAt, query.range) && (!query.outcomes?.length || query.outcomes.indexOf(row.outcome) >= 0))
      .sort((a, b) => b.id - a.id), query));
  }

  public clearTextBefore(date: IsoDate): Promise<number> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const old = this._db.tables.aiSessions.filter(row => row.startedAt < date && (row.question || row.answer));
      old.forEach(row => {
        row.question = '';
        row.answer = '';
      });
      return old.length;
    });
  }

  private _visible(): IAiSession[] {
    const { user, tables } = this._db;
    return this._db.has('supervisor') ? tables.aiSessions : tables.aiSessions.filter(row => sameText(row.requester.email, user.email));
  }
}

export class MemoryAiConnectionStore implements IAiConnectionStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public getTarget(): Promise<IAiTarget> {
    return this._db.call(() => ({
      siteId: `${new URL(this._db.siteInfo.siteUrl).hostname},11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222`,
      libraryId: '33333333-3333-4333-8333-333333333333'
    }));
  }
  public read<T>(key: AiConnectionKey): Promise<T | undefined> {
    return this._db.call(() => clone(this._db.tables.aiConnection[key]) as T | undefined);
  }
  public write<T>(key: AiConnectionKey, value: T): Promise<void> {
    return this._db.call(() => {
      this._db.demand(!!this._db.user.isSiteOwner);
      this._db.tables.aiConnection[key] = clone(value);
    });
  }
  public remove(key: AiConnectionKey): Promise<void> {
    return this._db.call(() => {
      this._db.demand(!!this._db.user.isSiteOwner);
      delete this._db.tables.aiConnection[key];
    });
  }
}

export class MemoryAppSettingsStore implements IAppSettingsStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public read(): Promise<AppSettingValues> {
    return this._db.call(() => clone(this._db.tables.appSettings) as AppSettingValues);
  }
  public write(values: AppSettingValues): Promise<void> {
    return this._db.call(() => {
      this._db.demand(!!this._db.user.isSiteOwner);
      Object.assign(this._db.tables.appSettings, clone(values));
    });
  }
}

export class MemorySiteFinder implements ISiteFinder {
  public constructor(private readonly _db: MemoryDatabase) {}

  public inspect(address: string): Promise<IInspectedSite> {
    return this._db.call(() => {
      const wanted = `${decodeURIComponent(address.trim().split(/[?#]/)[0]).replace(/\/+$/, '')}/`.toLowerCase();
      if (wanted.indexOf(`${new URL(this._db.siteInfo.siteUrl).origin}/`) !== 0) {
        throw new AppError('validation', 'The address is not on this SharePoint.');
      }
      const site = this._db.tables.otherSites.find(({ url }) => wanted.indexOf(`${url}/`.toLowerCase()) === 0);
      if (!site) {
        throw new AppError('not_found', 'The site does not exist.');
      }
      return { ...clone(site), chosenId: site.libraries.find(({ url }) => wanted.indexOf(`${decodeURIComponent(url)}/`.toLowerCase()) === 0)?.id };
    });
  }

  public searchDocuments(text: string, libraries: Pick<IKnowledgeSource, 'siteUrl' | 'libraryUrl'>[], top: number): Promise<ISourceDocument[]> {
    return this._db.call(() => {
      const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);
      const score = ({ title, content }: ISeedDocument): number => words.filter(word => `${title} ${content}`.toLowerCase().indexOf(word) >= 0).length;
      return this._readable().filter(document => libraries.some(({ libraryUrl }) => document.url.indexOf(`${libraryUrl}/`) === 0) && score(document) > 0)
        .sort((a, b) => score(b) - score(a)).slice(0, top).map(({ title, url, siteUrl, modifiedAt }) => ({ title, url, siteUrl, modifiedAt }));
    });
  }

  public readDocument({ url }: ISourceDocument): Promise<IDocumentContent> {
    return this._db.call(() => {
      const found = this._readable().find(document => document.url === url);
      if (!found) {
        throw new AppError('not_found', 'The document does not exist.');
      }
      return { kind: found.kind, content: found.content };
    });
  }

  private _readable(): ISeedDocument[] {
    const { tables, user } = this._db;
    return tables.otherDocuments.filter(({ readableBy }) => !readableBy || readableBy.indexOf(user.email) >= 0);
  }
}

export class MemoryEmailLogStore implements IEmailLogStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public add(entry: Pick<IEmailEntry, 'ticketId' | 'event' | 'recipientEmail'>): Promise<number> {
    return this._db.call(() => {
      const rows = this._db.tables.emailLog;
      const id = this._db.nextId('emailLog', rows);
      rows.push({ ...entry, id, isSent: false, attempts: 0, byEmail: this._db.user.email, at: this._db.now() });
      return id;
    });
  }
  public update(id: number, change: Pick<IEmailEntry, 'isSent' | 'attempts'> & { failReason?: string }): Promise<void> {
    return this._db.call(() => {
      const row = this._db.tables.emailLog.find(item => item.id === id);
      if (row) {
        Object.assign(row, change, change.isSent ? { sentAt: this._db.now(), failReason: undefined } : {});
      }
    });
  }
  public listUnsent(from: string): Promise<IEmailEntry[]> {
    return this._db.call(() => this._db.tables.emailLog.filter(row => !row.isSent && row.at >= from && sameText(row.byEmail, this._db.user.email)).map(row => clone(row)));
  }
}

export class MemoryErrorLogStore implements IErrorLogStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public add(entry: INewErrorEntry, screenshot?: Blob): Promise<void> {
    return this._db.call(() => {
      const rows = this._db.tables.errorLog;
      rows.push({
        ...clone(entry), id: this._db.nextId('errorLog', rows), at: this._db.now(), by: this._db.me,
        screenshotUrl: screenshot && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(screenshot) : undefined
      });
    });
  }
  public query(request: IPageRequest): Promise<IPage<IErrorEntry>> {
    return this._db.call(() => pageOf(this._db.tables.errorLog
      .filter(entry => this._db.user.isSiteOwner || sameText(entry.by.email, this._db.user.email))
      .sort((a, b) => b.id - a.id), request));
  }
  public removeBefore(date: IsoDate, most: number): Promise<number> {
    return this._db.call(() => {
      const rows = this._db.tables.errorLog;
      const old = rows.filter(({ at }) => at < date).slice(0, most);
      old.forEach(entry => rows.splice(rows.indexOf(entry), 1));
      return old.length;
    });
  }
}

export class MemoryUserStateStore implements IUserStateStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public read<K extends UserStateKey>(key: K): Promise<IUserStateMap[K] | undefined> {
    return this._db.call(() => clone(this._db.tables.userState[this._db.user.email]?.[key]) as IUserStateMap[K] | undefined);
  }
  public write<K extends UserStateKey>(key: K, value: IUserStateMap[K]): Promise<void> {
    return this._db.call(() => {
      const { email } = this._db.user;
      this._db.tables.userState[email] = { ...this._db.tables.userState[email], [key]: clone(value) };
    });
  }
}

export class MemoryIdentityStore implements IIdentityStore {
  public constructor(private readonly _db: MemoryDatabase) {}

  public getCurrentUser(): ReturnType<IIdentityStore['getCurrentUser']> {
    return this._db.call(() => this._db.currentUserInfo);
  }
  public getSiteInfo(): Promise<ISiteInfo> {
    return this._db.call(() => this._db.siteInfo);
  }
  public searchPeople(text: string, top: number): Promise<IPerson[]> {
    return this._db.call(() => this._db.tables.people
      .filter(person => contains(person.name, text) || contains(person.email, text))
      .slice(0, top)
      .map(toPerson));
  }
  public resolvePerson(email: string): Promise<IPerson | undefined> {
    return this._db.call(() => {
      const found = this._db.tables.people.find(person => sameText(person.email, email));
      return found && toPerson(found);
    });
  }
  public listRoleMembers(role: Role): Promise<IPerson[]> {
    return this._db.call(() => {
      // As in SharePoint: everybody may see who works in the helpdesk, only staff sees the employees.
      this._db.demand(this._db.isStaff || role !== 'requester');
      return this._db.tables.people.filter(person => person.roles.indexOf(role) >= 0).map(toPerson);
    });
  }
}

function toPerson({ id, name, email }: IPerson): IPerson {
  return { id, name, email };
}
