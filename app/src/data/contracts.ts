/**
 * Storage contracts. One interface per list (or closely related lists).
 *
 * Implementations: `data/memory` (tests, demo) and `data/sharepoint` (product).
 * Stores read and write; they hold NO business rules, send no notifications and write no audit entries by themselves.
 * That happens once, in `src/services`. Every failure is thrown as `AppError`.
 */
import type {
  AiConnectionKey, AppSettingValues, IAgent, IAiSession, IAiSessionInput, IAiSessionQuery, IArticle, IArticleContent, IArticleInput,
  IArticleQuery, IArticleVersion, IAttachment, IAuditEntry, IAuditQuery, ICategory, ICurrentUser, IDocumentContent, IEmailEntry,
  IErrorEntry, IFileUpload, IInspectedSite, IKnowledgeSource, INewAuditEntry, INewErrorEntry, INewNotification, INotification, IPage,
  IPageRequest, IPerson, IPublicThreadEntry, ISettingsMap, ISiteTimeZone, IsoDate, ISourceDocument, ISubCategory, ITicket, ITicketLink,
  ITicketQuery, IUserStateMap, Role, SettingKey, UserStateKey
} from '../domain';
import type { ITrustedFields } from '../rules';

export type { ITrustedFields };

/** Fields a service may write. Server-made fields (id, number, etag, created, modified) are left out. */
export type ITicketFields = Partial<
  Omit<
    ITicket,
    | 'id' | 'isNumberStored' | 'createdBy' | 'etag' | 'createdAt' | 'modifiedAt' | 'modifiedBy' | 'categoryName' | 'subCategoryName'
    | 'hasAttachments' | 'assignedAgent' | 'dueAt' | 'firstReplyDueAt' | 'firstReplyAt' | 'pendingSince' | 'resolvedAt' | 'closedAt' | 'assignedAt'
    | 'inProgressAt' | 'categoryId' | 'subCategoryId' | 'raisedFor' | 'mergedIntoId'
  >
> & {
  /** `null` clears the column, `undefined` leaves it as it is. */
  assignedAgent?: IPerson | null;
  dueAt?: IsoDate | null;
  firstReplyDueAt?: IsoDate | null;
  firstReplyAt?: IsoDate | null;
  pendingSince?: IsoDate | null;
  assignedAt?: IsoDate | null;
  inProgressAt?: IsoDate | null;
  resolvedAt?: IsoDate | null;
  closedAt?: IsoDate | null;
  categoryId?: number | null;
  subCategoryId?: number | null;
  raisedFor?: IPerson | null;
  mergedIntoId?: number | null;
};

export interface IFieldChange {
  field: string;
  oldValue: string;
  newValue: string;
  at: IsoDate;
  by: IPerson;
}

export interface ITicketStore {
  /** Requesters receive their own tickets only: SharePoint enforces it, and so does the memory store. */
  query(query: ITicketQuery): Promise<IPage<ITicket>>;
  /** Exact number of matches. Must work above 5,000 items. */
  count(query: ITicketQuery): Promise<number>;
  get(id: number): Promise<ITicket>;
  create(fields: ITicketFields): Promise<ITicket>;
  /** With `etag`, throws `conflict` when somebody else changed the ticket. Returns the stored ticket. */
  update(id: number, fields: ITicketFields, etag?: string): Promise<ITicket>;
  /** The staff-written copy that requesters read. */
  getPublicThread(id: number): Promise<{ entries: IPublicThreadEntry[]; etag: string }>;
  /** Threads of several tickets the user may read, at most 100. For the requester's notifications. */
  listPublicThreads(ids: number[]): Promise<{ ticketId: number; entries: IPublicThreadEntry[] }[]>;
  setPublicThread(id: number, entries: IPublicThreadEntry[], etag: string): Promise<void>;
  listAttachments(id: number): Promise<IAttachment[]>;
  /** Throws `conflict` when the ticket has a file with this name. */
  addAttachment(id: number, file: IFileUpload): Promise<IAttachment>;
  /** Content of a file on a ticket, comment or note, for copies to linked tickets. */
  readAttachment(attachment: IAttachment): Promise<Blob>;
  /** Changes the requester made to service fields directly in SharePoint, from version history. Staff only. */
  listRequesterChanges(id: number): Promise<IFieldChange[]>;
  /** Which fields hold what staff wrote, from version history. Asked before they are copied to other people's tickets. Staff only. */
  getTrust(id: number): Promise<ITrustedFields>;
}

export interface ITicketLinkQuery {
  /** At most 100 IDs each. Without any filter: all rows with this `isOpen`. */
  primaryIds?: number[];
  linkedIds?: number[];
  isOpen?: boolean;
}

/** HD_TicketLinks. Every method throws `access_denied` for requesters. */
export interface ITicketLinkStore {
  query(query: ITicketLinkQuery): Promise<ITicketLink[]>;
  add(link: Omit<ITicketLink, 'id' | 'etag'>): Promise<ITicketLink>;
  /** Always with the ETag: of two staff browsers only one succeeds, the other gets `conflict`. */
  update(id: number, fields: Partial<Omit<ITicketLink, 'id' | 'etag'>>, etag: string): Promise<ITicketLink>;
}

export interface IStoredComment {
  id: number;
  ticketId: number;
  html: string;
  at: IsoDate;
  by: IPerson;
  isImportant: boolean;
  isUrgent: boolean;
  copiedFrom?: string;
  attachments: IAttachment[];
}

export interface INewComment {
  ticketId: number;
  html: string;
  isImportant?: boolean;
  isUrgent?: boolean;
  copiedFrom?: string;
}

/** HD_TicketComments and HD_TicketNotes have the same shape and separate permissions. */
export interface ICommentStore {
  listByTicket(ticketId: number): Promise<IStoredComment[]>;
  /** Newest first, over all tickets. For activity reports. */
  listRecent(from: IsoDate, request?: IPageRequest): Promise<IPage<IStoredComment>>;
  add(comment: INewComment): Promise<IStoredComment>;
  /** Staff mark an entry as urgent or important after it was written. The text never changes. */
  setFlags(commentId: number, flags: { isImportant?: boolean; isUrgent?: boolean }): Promise<IStoredComment>;
  addAttachment(commentId: number, file: IFileUpload): Promise<IAttachment>;
}

export interface IArticleFields {
  status?: IArticle['status'];
  title?: string;
  summary?: string;
  categoryId?: number | null;
  subCategoryId?: number | null;
  tags?: string[];
  publishedAt?: IsoDate | null;
  approvedBy?: IPerson | null;
  rejectionReason?: string;
}

/** HD_KnowledgeDocuments and HD_KnowledgeArchive. */
export interface IKnowledgeStore {
  query(query: IArticleQuery): Promise<IPage<IArticle>>;
  count(query: IArticleQuery): Promise<number>;
  get(id: number, archived?: boolean): Promise<IArticle>;
  /** Looks in the library, then in the archive if the user may read it. */
  getByKey(key: string): Promise<IArticle | undefined>;
  /** The article behind the address of a file in the library. */
  getByUrl(url: string): Promise<IArticle | undefined>;
  getContent(id: number, archived?: boolean): Promise<IArticleContent>;
  /** New file as a minor version with status Draft. */
  create(input: IArticleInput): Promise<IArticle>;
  /** Changes file content and columns in one new minor version. */
  update(id: number, input: Partial<IArticleInput>, fields: IArticleFields): Promise<IArticle>;
  /** Writes `fields`, then publishes a major version of the article and its attached files and approves them. */
  publish(id: number, fields: IArticleFields): Promise<IArticle>;
  listVersions(id: number): Promise<IArticleVersion[]>;
  getVersionHtml(id: number, version: string): Promise<string>;
  /** Makes the content of an old version the newest draft. */
  restoreVersion(id: number, version: string): Promise<IArticle>;
  /**
   * Moves article and attached files to the staff-only archive. Safe to repeat. Throws when the article itself could not
   * be moved; `remainingFiles` names attached files that requesters can still read.
   */
  archive(id: number): Promise<{ article: IArticle; remainingFiles: string[] }>;
  /** Tries again to move attached files that `archive` left behind. Returns the names that are still in the library. */
  archiveFiles(archiveId: number): Promise<string[]>;
  /** Moves one attached file of an article in the library to the recycle bin. Supervisors only: authors may not delete. */
  removeAttachment(id: number, fileName: string): Promise<void>;
  /** Creates a NEW draft (0.1) with the last text and copies of the attached files, then recycles the archived one. */
  unarchive(archiveId: number): Promise<IArticle>;
  /** Article and attached files. */
  recycle(id: number, archived: boolean): Promise<void>;
  /** Full-text search in published articles as the current user. */
  search(text: string, top: number): Promise<IArticle[]>;
}

export interface IReferenceStore {
  listCategories(): Promise<ICategory[]>;
  /** Creates (`id` 0) or updates, including the rows for each agent. */
  saveCategory(category: ICategory): Promise<ICategory>;
  deleteCategory(id: number): Promise<void>;
  listSubCategories(): Promise<ISubCategory[]>;
  saveSubCategory(subCategory: ISubCategory): Promise<ISubCategory>;
  deleteSubCategory(id: number): Promise<void>;
  listAgents(): Promise<IAgent[]>;
  saveAgent(agent: IAgent): Promise<IAgent>;
  deleteAgent(id: number): Promise<void>;
}

export interface ISettingsStore {
  /** The stored value, or undefined when the row does not exist. Text that is not valid JSON throws `validation`. */
  read<K extends SettingKey>(key: K): Promise<Partial<ISettingsMap[K]> | undefined>;
  write<K extends SettingKey>(key: K, value: ISettingsMap[K]): Promise<void>;
}

export interface INotificationStore {
  /** Staff: rows for this person and for the given roles, newest first. */
  list(recipientEmail: string, roles: Role[], request: IPageRequest & { from?: IsoDate }): Promise<IPage<INotification>>;
  add(notification: INewNotification): Promise<void>;
  /** Only for rows addressed to one person. Role rows are marked in IUserStateStore. */
  markRead(ids: string[]): Promise<void>;
  /**
   * Has one of these people written a row for this ticket and event since `from`? Prevents double due-date alerts.
   * Everybody may add rows, so the caller names the writers it trusts.
   */
  exists(ticketId: number, event: INotification['event'], from: IsoDate, writtenBy: IPerson[]): Promise<boolean>;
}

export interface IAuditStore {
  query(query: IAuditQuery): Promise<IPage<IAuditEntry>>;
  add(entry: INewAuditEntry): Promise<void>;
}

export interface IAiLogStore {
  /** Creates or updates the row of the session. */
  save(session: IAiSessionInput): Promise<void>;
  query(query: IAiSessionQuery): Promise<IPage<IAiSession>>;
  /** Empties question and answer text older than the date. Returns the number of rows changed. */
  clearTextBefore(date: IsoDate): Promise<number>;
}

/** What a connection to the AI backend must belong to. */
export interface IAiTarget {
  /** Microsoft Graph ID of the data site: `contoso.sharepoint.com,<site GUID>,<web GUID>`, lower case. */
  siteId: string;
  /** List GUID of HD_KnowledgeDocuments, lower case, without braces. */
  libraryId: string;
}

export interface IAiConnectionStore {
  /** Read from SharePoint, never from a stored row. Any user may call it. */
  getTarget(): Promise<IAiTarget>;
  /** Parsed JSON of one row, or undefined. */
  read<T>(key: AiConnectionKey): Promise<T | undefined>;
  /** Site owners only. */
  write<T>(key: AiConnectionKey, value: T): Promise<void>;
  remove(key: AiConnectionKey): Promise<void>;
}

export interface IAppSettingsStore {
  /** Values that are filled in. Empty when the list does not exist yet. */
  read(): Promise<AppSettingValues>;
  /** Site owners only. An empty text clears a value. Rows that are missing are created. */
  write(values: AppSettingValues): Promise<void>;
}

/** Other SharePoint sites of the organization, with the rights of the signed-in person. */
export interface ISiteFinder {
  /** An address of a site, a library or a document. Another host is refused. */
  inspect(address: string): Promise<IInspectedSite>;
  /** Word, HTML and text documents of these libraries that hold one of the words and that the person can open. Best first. */
  searchDocuments(text: string, libraries: Pick<IKnowledgeSource, 'siteUrl' | 'libraryUrl'>[], top: number): Promise<ISourceDocument[]>;
  readDocument(document: ISourceDocument): Promise<IDocumentContent>;
}

/** Flags of the e-mails about tickets. SharePoint shows everybody only the rows of the own e-mails, site owners see all. */
export interface IEmailLogStore {
  add(entry: Pick<IEmailEntry, 'ticketId' | 'event' | 'recipientEmail'>): Promise<number>;
  update(id: number, change: Pick<IEmailEntry, 'isSent' | 'attempts'> & { failReason?: string }): Promise<void>;
  /** Not sent yet and written by the signed-in person since `from`. */
  listUnsent(from: IsoDate): Promise<IEmailEntry[]>;
}

export interface IErrorLogStore {
  add(entry: INewErrorEntry, screenshot?: Blob): Promise<void>;
  /** Newest first. SharePoint shows everybody except site owners only their own entries. */
  query(request: IPageRequest): Promise<IPage<IErrorEntry>>;
  /** Deletes older entries with their pictures, at most `most` in one run. Site owners only: SharePoint refuses everybody else. */
  removeBefore(date: IsoDate, most: number): Promise<number>;
}

export interface IUserStateStore {
  read<K extends UserStateKey>(key: K): Promise<IUserStateMap[K] | undefined>;
  write<K extends UserStateKey>(key: K, value: IUserStateMap[K]): Promise<void>;
}

export interface ISiteInfo {
  /** Data site, without a slash at the end. */
  siteUrl: string;
  siteTitle: string;
  timeZone: ISiteTimeZone;
  /** Page the app runs on, without its hash. Base for links in messages. */
  pageUrl: string;
}

export interface IIdentityStore {
  getCurrentUser(): Promise<ICurrentUser>;
  getSiteInfo(): Promise<ISiteInfo>;
  /** People picker source. */
  searchPeople(text: string, top: number): Promise<IPerson[]>;
  /** Adds the person to the site if needed and returns the ID on the data site. */
  resolvePerson(email: string): Promise<IPerson | undefined>;
  /** Direct members of a role's SharePoint group. Staff only. */
  listRoleMembers(role: Role): Promise<IPerson[]>;
}

/** Everything the services need. */
export interface IDataContext {
  tickets: ITicketStore;
  links: ITicketLinkStore;
  comments: ICommentStore;
  notes: ICommentStore;
  knowledge: IKnowledgeStore;
  reference: IReferenceStore;
  settings: ISettingsStore;
  notifications: INotificationStore;
  audit: IAuditStore;
  aiLog: IAiLogStore;
  aiConnection: IAiConnectionStore;
  appSettings: IAppSettingsStore;
  emailLog: IEmailLogStore;
  errorLog: IErrorLogStore;
  sites: ISiteFinder;
  userState: IUserStateStore;
  identity: IIdentityStore;
}
