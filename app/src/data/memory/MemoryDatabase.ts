import {
  AppError, type IAttachment, type ICurrentUser, type IFileUpload, type IPerson, type IPublicThreadEntry, type Role
} from '../../domain';
import type { IFieldChange, ISiteInfo, ITrustedFields } from '../contracts';
import { clone, sameText } from './paging';
import type { IMemorySeed, ISeedPerson } from './seed';

export interface IMemoryOptions {
  /** E-mail address of the signed-in person. */
  currentUser: string;
  now?: () => Date;
  /** Milliseconds each call takes. 0 in tests; the demo uses a little so that loading states can be seen. */
  latency?: number;
}

/**
 * The lists in memory, with the permissions of architecture section 10: requesters reach their own items only, internal
 * notes and the archive are for staff, settings are written by supervisors. So a screen or service that asks for too
 * much fails here as it would in SharePoint.
 */
export class MemoryDatabase {
  public readonly tables: Required<IMemorySeed>;
  /** Content of uploaded files by address. */
  public readonly files: Record<string, Blob> = {};
  /** Files of new comments and notes are kept with the comment itself. */
  public readonly requesterChanges: Record<number, IFieldChange[]> = {};
  public readonly threadEtags: Record<number, number> = {};
  /** Who wrote status, solution and agent. A ticket without an entry was written by staff. */
  public readonly trust: Record<number, ITrustedFields> = {};
  /** Members of the role groups that are no people of the table. */
  public readonly groupMembers: { role: Role; id: number; name: string; kind: 'group' | 'everyone' }[] = [];
  public currentUser: string;
  /** Set to make the next calls fail: `db.failNext(new AppError('throttled', ''))`. */
  private _failures: AppError[] = [];
  private _nextIds: Record<string, number> = {};
  private readonly _now: () => Date;
  private readonly _latency: number;

  public constructor(seed: IMemorySeed, options: IMemoryOptions) {
    const copy = clone(seed);
    this.tables = {
      people: copy.people ?? [],
      tickets: copy.tickets ?? [],
      links: copy.links ?? [],
      publicThreads: copy.publicThreads ?? {},
      ticketFiles: copy.ticketFiles ?? {},
      comments: copy.comments ?? [],
      notes: copy.notes ?? [],
      articles: copy.articles ?? [],
      categories: copy.categories ?? [],
      subCategories: copy.subCategories ?? [],
      agents: copy.agents ?? [],
      settings: copy.settings ?? {},
      notifications: copy.notifications ?? [],
      audit: copy.audit ?? [],
      aiSessions: copy.aiSessions ?? [],
      aiConnection: copy.aiConnection ?? {},
      appSettings: copy.appSettings ?? {},
      emailLog: copy.emailLog ?? [],
      errorLog: copy.errorLog ?? [],
      otherSites: copy.otherSites ?? [],
      otherDocuments: copy.otherDocuments ?? [],
      userState: copy.userState ?? {},
      site: {
        siteUrl: 'https://contoso.sharepoint.com/sites/helpdesk',
        siteTitle: 'Helpdesk',
        timeZone: { id: 'Europe/London', label: '(UTC+00:00) Dublin, Edinburgh, Lisbon, London' },
        pageUrl: 'https://contoso.sharepoint.com/sites/helpdesk/SitePages/Helpdesk.aspx',
        ...copy.site
      }
    };
    this.currentUser = options.currentUser;
    this._now = options.now ?? (() => new Date());
    this._latency = options.latency ?? 0;
  }

  public now(): string {
    return this._now().toISOString();
  }

  public failNext(...errors: AppError[]): void {
    this._failures.push(...errors);
  }

  /** Every store call goes through here: waiting time, planned failures, and thrown errors become rejections. */
  public async call<T>(work: () => T): Promise<T> {
    await (this._latency > 0 ? new Promise(resolve => setTimeout(resolve, this._latency)) : Promise.resolve());
    const failure = this._failures.shift();
    if (failure) {
      throw failure;
    }
    return work();
  }

  public nextId(table: string, existing: { id: number }[]): number {
    const highest = existing.reduce((max, item) => Math.max(max, item.id), 0);
    this._nextIds[table] = Math.max(this._nextIds[table] ?? 0, highest) + 1;
    return this._nextIds[table];
  }

  public get user(): ISeedPerson {
    return this.tables.people.find(person => sameText(person.email, this.currentUser))
      ?? { id: 0, name: this.currentUser, email: this.currentUser, roles: [] };
  }

  /** The signed-in person without roles. */
  public get me(): IPerson {
    const { id, name, email } = this.user;
    return { id, name, email };
  }

  public get currentUserInfo(): ICurrentUser {
    return { person: this.me, roles: [...this.user.roles], isSiteOwner: !!this.user.isSiteOwner };
  }

  public get siteInfo(): ISiteInfo {
    return clone(this.tables.site) as ISiteInfo;
  }

  public has(...roles: Role[]): boolean {
    return roles.some(role => this.user.roles.indexOf(role) >= 0);
  }

  public get isStaff(): boolean {
    return this.has('agent', 'supervisor');
  }

  public demand(condition: boolean): void {
    if (!condition) {
      throw new AppError('access_denied', 'Access denied.');
    }
  }

  public threadOf(ticketId: number): IPublicThreadEntry[] {
    return this.tables.publicThreads[ticketId] ?? [];
  }

  public storeFile(folder: string, file: IFileUpload): IAttachment {
    const canLink = typeof URL.createObjectURL === 'function';
    const url = canLink ? URL.createObjectURL(file.content) : `${this.tables.site.siteUrl}/${folder}/${encodeURIComponent(file.fileName)}`;
    this.files[url] = file.content;
    return { fileName: file.fileName, url, sizeInBytes: file.content.size };
  }
}
