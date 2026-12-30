/**
 * What screens may call. Screens never use a store, SharePoint or `fetch` directly.
 * Services apply the business rules, write audit entries and send notifications.
 * Every method can throw `AppError`; show it with <ErrorMessage error={...} />.
 */
import type {
  AuditAction, IAgent, IAiPause, IAiSession, IAiSessionInput, IAiSessionQuery, IArticle, IArticleContent, IArticleInput,
  IArticleQuery, IArticleVersion, IAttachment, IAuditEntry, IAuditQuery, IBulkResult, ICategory, IConversationEntry,
  ICurrentUser, IDateRange, IDocumentContent, IErrorEntry, IFileUpload, IInspectedSite, IKnowledgeSource, ILeftFiles, INewAuditEntry, INewTicket, INotification,
  IPage, IPageRequest, IPerson, ISettingsMap, ISourceDocument, ISubCategory, ITicket, ITicketClassification, ITicketLink,
  ITicketQuery, IsoDate, Role, SettingKey, TicketPriority, TicketStatus
} from '../domain';
import type { IFieldChange, ISiteInfo } from '../data/contracts';
import type {
  ArticleAction, IAgentDashboard, IAgentNumbers, IAgentReport, IAllowedActions, IAnalyticsNumbers, IAssistantQuality, IDashboardNumbers, IDayActivity,
  IInsightNumbers, IKnowledgeSummary, IMonthTrends, IMonthVolume, IRequesterSummary, ISlaResult, Occurrence, PeriodName, RuleReason
} from '../rules';

/** What the current user may do with one ticket now. Use it to hide or disable commands. */
export type ITicketActions = IAllowedActions;

/** Due state with the working minutes left (negative when overdue) and the used share in percent. */
export type ISlaInfo = ISlaResult;

export interface ITicketDetail {
  ticket: ITicket;
  sla: ISlaInfo;
  actions: ITicketActions;
  /** Staff: the main ticket that this one mirrors. Work happens there. */
  primary?: { ticket: ITicket; link: ITicketLink };
  /** Staff: tickets of other people that mirror this one. `ticket` is missing until the person has confirmed. */
  linked: { link: ITicketLink; ticket?: ITicket }[];
  /** Staff: everybody who receives a public reply. Warn before sending when there is more than one. */
  replyRecipients: IPerson[];
  attachments: IAttachment[];
  /** Direct changes by the requester that staff should notice. */
  requesterChanges: IFieldChange[];
  /**
   * Staff: the creator of this ticket named another person as requester directly in SharePoint. Answers go to the
   * creator. Undefined for a ticket that staff raised for somebody.
   */
  unprovenRequester?: IPerson;
  /** Last moment at which the requester can open a solved ticket again. */
  reopenUntil?: IsoDate;
}

export interface IReplyInput {
  html: string;
  files?: IFileUpload[];
  isImportant?: boolean;
  isUrgent?: boolean;
  /** Staff: set this status together with the reply. */
  newStatus?: TicketStatus;
  /** Needed when a first reply assigns a ticket that has no category yet. */
  classification?: ITicketClassification;
}

export interface IResolveInput {
  resolutionHtml: string;
  createKnowledgeDraft: boolean;
}

export interface IMergeInput {
  primaryId: number;
  /** Tickets that are merged into the primary ticket. Their replies, notes and files are copied to it as internal notes. */
  otherIds: number[];
  /** At least 10 characters. */
  reason: string;
}

export interface IMergeCheck {
  allowed: boolean;
  /** Why not. Texts for every reason are in `ruleText` (src/components). */
  reason?: RuleReason;
  /** The ticket that caused the refusal. */
  ticketId?: number;
  /** How many more tickets the group can take. */
  roomLeft?: number;
  maxPerGroup: number;
}

export type BulkAction =
  | { kind: 'status'; status: TicketStatus }
  | { kind: 'priority'; priority: TicketPriority }
  | { kind: 'assign'; agent: IPerson }
  /** One solution for all of them. */
  | { kind: 'resolve'; resolutionHtml: string };

export interface ITicketService {
  query(query: ITicketQuery): Promise<IPage<ITicket>>;
  count(query: ITicketQuery): Promise<number>;
  /** Reads every page. Reports and exports only; stops at `limit` (default 20,000). */
  queryAll(query: ITicketQuery, limit?: number, onProgress?: (loaded: number) => void): Promise<{ items: ITicket[]; isComplete: boolean }>;
  getDetail(id: number): Promise<ITicketDetail>;
  getSla(ticket: ITicket): Promise<ISlaInfo>;
  /** Due state for a whole list at once. */
  getSlaMap(tickets: ITicket[]): Promise<Record<number, ISlaInfo>>;
  getActions(ticket: ITicket): Promise<ITicketActions>;

  create(input: INewTicket): Promise<{ ticket: ITicket; failedFiles: string[] }>;
  /** Link that lets the person confirm a ticket an agent raised. Holds the ticket number only. */
  getConfirmationLink(ticket: ITicket): Promise<string>;
  /** Requester: creates the own ticket for `HD-12`, or returns the one that exists already. */
  confirmRaisedTicket(ticketNumber: string): Promise<ITicket>;

  /** Public replies and, for staff, internal notes. Oldest first. */
  getConversation(ticketId: number): Promise<IConversationEntry[]>;
  reply(ticketId: number, input: IReplyInput): Promise<{ failedFiles: string[] }>;
  addNote(ticketId: number, input: Pick<IReplyInput, 'html' | 'files' | 'isImportant' | 'isUrgent'>): Promise<{ failedFiles: string[] }>;
  /** Staff mark a reply or note as urgent or important afterwards. `entryId` is `IConversationEntry.id`. */
  flagEntry(ticketId: number, entryId: string, flags: { isImportant?: boolean; isUrgent?: boolean }): Promise<void>;
  addFiles(ticketId: number, files: IFileUpload[]): Promise<{ failedFiles: string[] }>;

  changeStatus(ticketId: number, status: TicketStatus): Promise<ITicket>;
  updateClassification(ticketId: number, change: ITicketClassification): Promise<ITicket>;
  assign(ticketId: number, agent: IPerson): Promise<ITicket>;
  /** The current agent takes the ticket. */
  takeOver(ticketId: number, classification?: ITicketClassification): Promise<ITicket>;
  unassign(ticketId: number): Promise<ITicket>;
  /** Hands all open tickets of the current agent to somebody else. */
  delegateMine(to: IPerson): Promise<IBulkResult>;
  /** Resolves the ticket and tells the requesters of all linked tickets. `article` is missing when the wanted draft failed. */
  resolve(ticketId: number, input: IResolveInput): Promise<{ ticket: ITicket; article?: IArticle }>;
  /** Turns the solution of a finished ticket into an article draft, for example after the first attempt failed. */
  createKnowledgeDraft(ticketId: number): Promise<IArticle>;
  close(ticketId: number, feedback?: { score?: number; comment?: string }): Promise<ITicket>;
  rate(ticketId: number, feedback: { score?: number; comment?: string }): Promise<ITicket>;
  reopen(ticketId: number, reason: string): Promise<ITicket>;
  /** Does the text sound like "please reopen"? Suggests the Reopen button in the reply box. */
  suggestsReopening(ticket: ITicket, text: string): boolean;
  escalate(ticketId: number, reason: string): Promise<ITicket>;
  checkMerge(input: IMergeInput): Promise<IMergeCheck>;
  merge(input: IMergeInput): Promise<IBulkResult>;
  /** Posts one public reply to every linked ticket. */
  notifyLinked(primaryId: number, html: string): Promise<IBulkResult>;
  bulk(ticketIds: number[], action: BulkAction): Promise<IBulkResult>;

  getPins(role: Role): Promise<number[]>;
  setPinned(role: Role, ticketId: number, pinned: boolean): Promise<number[]>;

  /** Pending longer than the setting allows: the list for "Remind" and "Close selected". */
  listStalePending(): Promise<{ ticket: ITicket; pendingHours: number; stage: 'reminder1' | 'reminder2' | 'close' }[]>;
  /** Posts a public reminder and tells the requester. */
  remindPending(ticketIds: number[]): Promise<IBulkResult>;
  /** Supervisors: closes tickets whose waiting time is over. */
  closeStalePending(ticketIds: number[]): Promise<IBulkResult>;
  /**
   * Work that needs a staff browser: assigns new tickets left without an agent, sends due-date alerts once, and copies
   * missing public replies. Safe to call again and from several browsers. The shell calls it once a minute.
   */
  runStaffTasks(): Promise<{ assigned: number; alerts: number; linked: number }>;
}

export interface IKnowledgeService {
  query(query: IArticleQuery): Promise<IPage<IArticle>>;
  count(query: IArticleQuery): Promise<number>;
  getContent(id: number, archived?: boolean): Promise<IArticleContent>;
  /** The approved text, also for staff, who would otherwise see a newer draft. Not cleaned: never put it on a page. */
  getPublishedHtml(article: IArticle): Promise<string>;
  /** For the address `/knowledge/:id`: accepts the item ID or the stable article key. */
  find(idOrKey: string): Promise<IArticle>;
  /** The article behind the address of a file, for the sources of an answer. */
  findByUrl(url: string): Promise<IArticle | undefined>;
  /** SharePoint search, or title and summary when search has no index yet. */
  search(text: string, top?: number): Promise<IArticle[]>;
  /** Older than 180 days since publication. */
  isPossiblyOutdated(article: IArticle): boolean;
  /** Older than 90 days: highlighted for supervisors. */
  needsReview(article: IArticle): boolean;

  /** What the current user may do with this article now. */
  getActions(article: IArticle): Promise<IArticleActions>;
  /** Days between two dates in the time zone of the site, counted as calendar days. Undefined without a date. */
  getAgeInDays(date: IsoDate | undefined): Promise<number | undefined>;
  /** Dates that are at least `fewest` and at most `most` calendar days ago, in the time zone of the site. For filters. */
  getDaysAgoRange(fewest: number, most?: number): Promise<IDateRange>;

  /** With `submit`, the article goes to the supervisors in the same step. */
  createDraft(input: IArticleInput, options?: { submit?: boolean }): Promise<IArticle>;
  /**
   * Saves a new draft; a published version stays readable until the draft is approved. An agent who changes the article of
   * somebody else always submits it, because the draft belongs to its author. With `basedOnVersion`, throws `conflict`
   * when somebody saved in the meantime.
   */
  updateDraft(id: number, input: Partial<IArticleInput>, options?: { submit?: boolean; basedOnVersion?: string }): Promise<IArticle>;
  /** Title, text and category for an article about a ticket. Internal notes and replies are not used. */
  draftFromTicket(ticketId: number): Promise<{ ticket: ITicket; input: IArticleInput }>;
  /** Takes effect at once, also for readers of the published version. Supervisors only. */
  removeAttachment(id: number, fileName: string): Promise<void>;
  submit(id: number): Promise<IArticle>;
  /** Approve and publish. Supervisors only. */
  publish(id: number): Promise<IKnowledgeChange>;
  publishSelected(ids: number[]): Promise<IBulkResult>;
  reject(id: number, reason: string): Promise<IArticle>;
  /** Status Withdrawn, then into the archive. */
  withdraw(id: number): Promise<IKnowledgeChange>;
  /** From the archive back to a draft. */
  restoreFromArchive(archiveId: number): Promise<IArticle>;
  remove(id: number, archived: boolean): Promise<IKnowledgeChange>;
  /** What is left from withdrawals that did not finish. Empty for everybody but supervisors. */
  getOpenWork(): Promise<IKnowledgeOpenWork>;
  /** Tries again to move the attached files of a withdrawn article. Returns the names that are still readable. */
  retryAttachedFiles(articleKey: string): Promise<string[]>;
  listVersions(id: number): Promise<IArticleVersion[]>;
  getVersionHtml(id: number, version: string): Promise<string>;
  restoreVersion(id: number, version: string): Promise<IArticle>;
  /** E-mail addresses, phone numbers and names of the source ticket found in a draft, for review before publishing. */
  findPersonalData(html: string, sourceTicketId?: number): Promise<string[]>;
}

export type IArticleActions = Record<ArticleAction, boolean>;

export interface IKnowledgeOpenWork {
  /** Withdrawn articles that requesters can still read: `withdraw` again. */
  stillVisible: IArticle[];
  /** Attached files of withdrawn articles that requesters can still read. */
  leftFiles: ILeftFiles[];
}

export interface IKnowledgeChange {
  article?: IArticle;
  /** The article could not be moved: requesters can still read it. Show in red with "Try again". */
  isStillVisible: boolean;
  /** Attached files that requesters can still read. */
  remainingFiles: string[];
}

export interface INotificationService {
  /** Whether the host can send e-mail at all. */
  readonly canSendEmail: boolean;
  /** Sends a test e-mail to the signed-in person and returns the address. Fails when the permission is missing. */
  sendTestEmail(): Promise<string>;
  /** Sends the e-mails of the signed-in person again that failed in the last day. Returns how many were tried. */
  retryEmails(): Promise<number>;
  /** Newest first, for the current user in the given role. */
  list(role: Role, request?: IPageRequest): Promise<IPage<INotification>>;
  countUnread(role: Role): Promise<number>;
  markRead(role: Role, notifications: INotification[]): Promise<void>;
  markAllRead(role: Role): Promise<void>;
  /** Applies the notification rules and writes the rows. Never throws. */
  notify(occurrence: Occurrence): Promise<void>;
}

export interface IConfigurationService {
  /** Stored value completed with defaults. */
  get<K extends SettingKey>(key: K): Promise<ISettingsMap[K]>;
  /** Keys whose stored text could not be used, so that the default is active. */
  getInvalidKeys(): Promise<SettingKey[]>;
  /**
   * Validates, saves and writes the audit entry. With `basedOn`, the value the screen was filled with, it throws `conflict`
   * when somebody saved another value in the meantime. The same for the lists below.
   */
  set<K extends SettingKey>(key: K, value: ISettingsMap[K], basedOn?: ISettingsMap[K]): Promise<void>;
  /** Forgets values kept in memory. */
  refresh(): void;

  listCategories(includeInactive?: boolean): Promise<ICategory[]>;
  saveCategory(category: ICategory, basedOn?: ICategory): Promise<ICategory>;
  /** Refused while tickets or sub-categories use it. */
  deleteCategory(id: number): Promise<void>;
  listSubCategories(categoryId?: number, includeInactive?: boolean): Promise<ISubCategory[]>;
  saveSubCategory(subCategory: ISubCategory, basedOn?: ISubCategory): Promise<ISubCategory>;
  deleteSubCategory(id: number): Promise<void>;
  listAgents(includeInactive?: boolean): Promise<IAgent[]>;
  saveAgent(agent: IAgent, basedOn?: IAgent): Promise<IAgent>;
  /** Refused while a category names the person: somebody without a row counts as available. */
  deleteAgent(id: number): Promise<void>;
  setAiPause(paused: boolean, reason?: string): Promise<IAiPause>;
}

/** Every report says whether it saw all tickets: `isComplete` is false above 20,000 tickets. */
export interface IReport<T> {
  data: T;
  isComplete: boolean;
  /** When the tickets were read. Reports keep them for one minute; `refresh` reads again. */
  readAt: IsoDate;
}

export interface IAnalytics extends IAnalyticsNumbers {
  /** By month of creation; `slaMetPercent` belongs to the tickets finished in that month. */
  months: (IMonthVolume & { slaMetPercent?: number })[];
  trends: IMonthTrends;
}

/** Numbers come from `src/rules/measures.ts`, where the types and their exact meaning are described. */
export interface IReportService {
  /** Own tickets of the requester. */
  getRequesterSummary(): Promise<IReport<IRequesterSummary>>;
  /** The current agent. */
  getAgentDashboard(): Promise<IReport<IAgentDashboard>>;
  getAgentReport(): Promise<IReport<IAgentReport>>;
  /** Figures of the signed-in person for a period. */
  getOwnInsights(range: IDateRange): Promise<IReport<IInsightNumbers>>;
  /** Supervisor dashboard: open tickets, and everything created or finished in the range. */
  getDashboard(range: IDateRange, categoryName?: string): Promise<IReport<IDashboardNumbers>>;
  /** One row per agent: workload now, and work done in the range. */
  getAgentNumbers(range: IDateRange, categoryName?: string): Promise<IReport<IAgentNumbers[]>>;
  /** Tickets received and finished per day. */
  getActivity(range: IDateRange, agentEmail?: string): Promise<IReport<IDayActivity[]>>;
  /** The last seven days including today, in the time zone of the site. */
  getLastSevenDays(): Promise<IDateRange>;
  /** Open tickets that are overdue or due soon, most urgent first. */
  getBreaches(): Promise<IReport<{ ticket: ITicket; sla: ISlaInfo }[]>>;
  /** With `agentEmail`: the tickets of one agent only. */
  getAnalytics(range: IDateRange, agentEmail?: string): Promise<IReport<IAnalytics>>;
  /** Tickets finished in the range that have a score or a comment, latest first. */
  getFeedback(range: IDateRange, agentEmail?: string): Promise<IReport<ITicket[]>>;
  getAiQuality(range: IDateRange): Promise<IReport<IAssistantQuality>>;
  getKnowledgeSummary(): Promise<IReport<IKnowledgeSummary>>;
  /** Start and end of "today", "this week" or "this month" in the time zone of the site. */
  getPeriod(name: PeriodName): Promise<IDateRange>;
  /** Whole days chosen by the user ("2026-12-01" to "2026-12-24") as a range in the time zone of the site. */
  getRange(fromDate: string, toDate: string): Promise<IDateRange>;
  /** CSV text of all matching tickets, with protection against formulas. */
  exportTickets(query: ITicketQuery): Promise<IReport<string>>;
  refresh(): void;
}

export interface IAuditService {
  query(query: IAuditQuery): Promise<IPage<IAuditEntry>>;
  /** Writes one entry; a failure is logged and never stops the user's action. */
  record(entry: INewAuditEntry): Promise<void>;
  /** At most 20,000 entries; `isComplete` tells whether that was enough. */
  exportCsv(query: IAuditQuery): Promise<IReport<string>>;
  readonly configActions: readonly AuditAction[];
}

export interface IUserService {
  getCurrentUser(): Promise<ICurrentUser>;
  getSiteInfo(): Promise<ISiteInfo>;
  searchPeople(text: string): Promise<IPerson[]>;
  listRoleMembers(role: Role): Promise<IPerson[]>;
  /** Reads the roles again, for "Check again". */
  refreshUser(): Promise<ICurrentUser>;
  getLastRole(): Promise<Role | undefined>;
  /** The role the user works in. Rules depend on it: a supervisor who works as requester has requester rights. Set by the shell. */
  setActiveRole(role: Role): void;
  getActiveRole(): Role;
}

/** Session log of the assistant. */
export interface IAiLogService {
  save(session: IAiSessionInput): Promise<void>;
  query(query: IAiSessionQuery): Promise<IPage<IAiSession>>;
  /** Marks the session and tells the supervisors. */
  report(session: IAiSessionInput): Promise<void>;
  /** Removes stored questions older than the setting. Supervisors only. */
  cleanUp(now?: IsoDate): Promise<number>;
}

/** Is the data structure there? The setup screens use `src/provisioning/contracts.ts` for the details. */
export type SetupState = 'ready' | 'missing' | 'incomplete' | 'update_available';

/** Which SharePoint libraries are knowledge. Everybody can read the list; only owners of the site can change it. */
export interface IKnowledgeSourceService {
  list(): Promise<IKnowledgeSource[]>;
  /** The site and its libraries behind an address, as the signed-in person sees them. */
  inspect(address: string): Promise<IInspectedSite>;
  /** Rules: `sourceKnown`, `sourceLimit`. */
  add(site: IInspectedSite, libraryId: string): Promise<IKnowledgeSource[]>;
  remove(source: IKnowledgeSource): Promise<IKnowledgeSource[]>;
  /** Documents of all sources that fit the words and that the signed-in person can open. */
  search(text: string, top: number): Promise<ISourceDocument[]>;
  read(document: ISourceDocument): Promise<IDocumentContent>;
}

export interface IErrorLogService {
  /** Never fails: a fault of the log must not disturb anybody. Repeated faults are left out. */
  record(error: Error, page: string, capture: () => Promise<Blob | undefined>): Promise<void>;
  /** Site owners see all entries. */
  query(request: IPageRequest): Promise<IPage<IErrorEntry>>;
  /** Deletes entries that are older than 90 days, once per visit of a site owner. Never fails. */
  cleanUp(): Promise<void>;
}

export interface IServices {
  errors: IErrorLogService;
  sources: IKnowledgeSourceService;
  tickets: ITicketService;
  knowledge: IKnowledgeService;
  notifications: INotificationService;
  configuration: IConfigurationService;
  reports: IReportService;
  audit: IAuditService;
  users: IUserService;
  aiLog: IAiLogService;
}
