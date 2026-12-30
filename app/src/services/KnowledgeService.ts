import {
  ARTICLE_FILE_LIMITS, AppError, type IArticle, type IArticleContent, type IArticleInput, type IArticleQuery, type IArticleVersion,
  type IBulkResult, type IDateRange, type ILeftFiles, type INewAuditEntry, type IPage, type IsoDate, type ITicket, toAppError
} from '../domain';
import type { IArticleFields } from '../data/contracts';
import { serviceStrings } from '../loc';
import {
  articleAudit, type ArticleAuditAction, type ArticleAction, articleAge, automaticSummary, checkArticleAction, escapeHtml, type IActor, plainText,
  sameEmail, type WorkingCalendar
} from '../rules';
import type { AuditService } from './basicServices';
import type {
  IArticleActions, IConfigurationService, IKnowledgeChange, IKnowledgeOpenWork, IKnowledgeService
} from './contracts';
import type { NotificationService } from './NotificationService';
import { isEmptyHtml, sanitizeHtml } from './sanitizeHtml';
import { demandAllowed, logProblem, ruleError, type ServiceContext } from './ServiceContext';

const SEARCH_TOP = 10;
const SUBMITTED: IArticleFields = { status: 'In Review', rejectionReason: '' };

export interface IKnowledgeServiceOptions {
  configuration: IConfigurationService;
}

export class KnowledgeService implements IKnowledgeService {
  /** The age of an article is asked while rendering, so the calendar must be there without waiting. */
  private _calendar: WorkingCalendar | undefined;

  public constructor(
    private readonly _context: ServiceContext, private readonly _audit: AuditService,
    private readonly _notifications: NotificationService, private readonly _options: IKnowledgeServiceOptions
  ) {}

  // Reading ----------------------------------------------------------------------------------------------------------

  public async query(query: IArticleQuery): Promise<IPage<IArticle>> {
    const scoped = await this._scoped(query);
    return this._context.data.knowledge.query(scoped);
  }

  public async count(query: IArticleQuery): Promise<number> {
    return this._context.data.knowledge.count(await this._scoped(query));
  }

  public async getContent(id: number, archived: boolean = false): Promise<IArticleContent> {
    const [actor] = await Promise.all([this._context.getActor(), this._loadCalendar()]);
    const content = await this._context.data.knowledge.getContent(id, archived);
    if (actor.role === 'requester' && content.article.status !== 'Published') {
      throw new AppError('not_found', 'The article is not published.');
    }
    return { ...content, html: sanitizeHtml(content.html, { imageOrigin: location.origin }) };
  }

  public async getPublishedHtml({ id, version }: IArticle): Promise<string> {
    const { knowledge } = this._context.data;
    // 2.1 is a draft on top of the approved version 2.0.
    return /\.0$/.test(version) ? (await knowledge.getContent(id)).html : knowledge.getVersionHtml(id, `${version.split('.')[0]}.0`);
  }

  public async find(idOrKey: string): Promise<IArticle> {
    if (/^\d+$/.test(idOrKey)) {
      return this._context.data.knowledge.get(Number(idOrKey));
    }
    const article = await this._context.data.knowledge.getByKey(idOrKey);
    if (!article) {
      throw new AppError('not_found', 'The article was not found.');
    }
    return article;
  }

  public findByUrl(url: string): Promise<IArticle | undefined> {
    return this._context.data.knowledge.getByUrl(url);
  }

  public async search(text: string, top: number = SEARCH_TOP): Promise<IArticle[]> {
    const trimmed = text.trim();
    if (!trimmed) {
      return [];
    }
    const { knowledge } = this._context.data;
    let found: IArticle[] = [];
    try {
      found = await knowledge.search(trimmed, top);
    } catch (error) {
      logProblem('Search articles', error);
    }
    if (found.length === 0) {
      // No search index yet, or search is not available: look in title, summary and tags.
      found = (await knowledge.query({ text: trimmed, statuses: ['Published'], pageSize: top })).items;
    }
    return found.filter(article => article.status === 'Published').slice(0, top);
  }

  public isPossiblyOutdated(article: IArticle): boolean {
    return this._age(article) === 'outdated';
  }

  public needsReview(article: IArticle): boolean {
    return this._age(article) !== 'current';
  }

  public async getActions(article: IArticle): Promise<IArticleActions> {
    const actor = await this._context.getActor();
    // A reason is asked for when the user rejects; here only role and status count.
    const may = (action: ArticleAction): boolean => checkArticleAction(article, action, actor, 'reason').allowed;
    return {
      edit: !article.isArchived && may('edit'),
      submit: !article.isArchived && may('submit'),
      approve: !article.isArchived && may('approve'),
      reject: !article.isArchived && may('reject'),
      withdraw: !article.isArchived && may('withdraw'),
      delete: may('delete'),
      restore: article.isArchived && may('restore'),
      restoreVersion: !article.isArchived && may('restoreVersion')
    };
  }

  public async getAgeInDays(date: IsoDate | undefined): Promise<number | undefined> {
    const time = Date.parse(date ?? '');
    if (isNaN(time)) {
      return undefined;
    }
    const calendar = await this._context.getCalendar();
    return calendar.dayNumber(this._context.now().getTime()) - calendar.dayNumber(time);
  }

  public async getDaysAgoRange(fewest: number, most?: number): Promise<IDateRange> {
    const calendar = await this._context.getCalendar();
    const today = calendar.dayNumber(this._context.now().getTime());
    return {
      from: most === undefined ? undefined : new Date(calendar.startOfDay(today - most)).toISOString(),
      to: fewest <= 0 ? undefined : new Date(calendar.startOfDay(today - fewest + 1) - 1).toISOString()
    };
  }

  // Drafts -----------------------------------------------------------------------------------------------------------

  public async createDraft(input: IArticleInput, options: { submit?: boolean } = {}): Promise<IArticle> {
    await this._context.demandStaff();
    const article = await this._context.data.knowledge.create(this._clean(input, true) as IArticleInput);
    await this._record('Draft Created', article, '', article.status);
    if (input.sourceTicketId) {
      await this._markTicket(input.sourceTicketId);
    }
    if (options.submit) {
      return this.submit(article.id);
    }
    await this._notifications.notify({ kind: 'articleDraft', article });
    return article;
  }

  public async updateDraft(
    id: number, input: Partial<IArticleInput>, options: { submit?: boolean; basedOnVersion?: string } = {}
  ): Promise<IArticle> {
    const article = await this._demand(id, 'edit');
    const actor = await this._context.getActor();
    if (options.basedOnVersion !== undefined && options.basedOnVersion !== article.version) {
      throw new AppError('conflict', 'Somebody else saved this article in the meantime.');
    }
    const clean = this._clean(input, false);
    if (clean.attachments?.length) {
      const { attachments } = await this._context.data.knowledge.getContent(id);
      demandFileCount([...attachments, ...clean.attachments]);
    }
    const summary = await this._renewedSummary(article, clean);
    if (summary !== undefined) {
      clean.summary = summary;
    }
    const submits = options.submit || (actor.role === 'agent' && !sameEmail(article.author.email, actor.email));
    // One write, so that a proposal for somebody else's article never stays behind as a draft that its writer cannot open.
    const fields: IArticleFields = submits ? SUBMITTED : { status: 'Draft' };
    const stored = await this._context.data.knowledge.update(id, clean, fields);
    // SharePoint shows the draft to its author and to supervisors only: another agent reads the published version back.
    const updated: IArticle = { ...stored, title: clean.title ?? stored.title, status: submits ? 'In Review' : 'Draft' };
    await this._record('Edited', updated, article.status, updated.status);
    if (submits) {
      await this._afterSubmit(article, updated, 'Draft');
    }
    return updated;
  }

  public async draftFromTicket(ticketId: number): Promise<{ ticket: ITicket; input: IArticleInput }> {
    await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    const part = (title: string, html: string): string => (isEmptyHtml(html) ? '' : `<h2>${escapeHtml(title)}</h2>${sanitizeHtml(html)}`);
    return {
      ticket,
      input: {
        title: ticket.title,
        html: part(serviceStrings.knowledgeDraftIntro, ticket.descriptionHtml) + part(serviceStrings.knowledgeDraftSolution, ticket.resolutionHtml),
        categoryId: ticket.categoryId, subCategoryId: ticket.subCategoryId, tags: [], sourceTicketId: ticket.id
      }
    };
  }

  public async removeAttachment(id: number, fileName: string): Promise<void> {
    await this._context.demandSupervisor();
    const article = await this._context.data.knowledge.get(id);
    await this._context.data.knowledge.removeAttachment(id, fileName);
    await this._record('Edited', article, fileName, '');
  }

  public async submit(id: number): Promise<IArticle> {
    const article = await this._demand(id, 'submit');
    const updated = await this._context.data.knowledge.update(id, {}, SUBMITTED);
    await this._afterSubmit(article, updated, article.status);
    return updated;
  }

  public async reject(id: number, reason: string): Promise<IArticle> {
    const article = await this._demand(id, 'reject', reason);
    const updated = await this._context.data.knowledge.update(id, {}, { status: 'Draft', rejectionReason: reason.trim() });
    await this._record('Rejected / Returned', updated, article.status, updated.status, reason.trim());
    await this._notifications.notify({ kind: 'articleRejected', article: updated, reason: reason.trim() });
    return updated;
  }

  // Publishing -------------------------------------------------------------------------------------------------------

  public async publish(id: number): Promise<IKnowledgeChange> {
    const updated = await this._publishOne(id);
    return { article: updated, isStillVisible: false, remainingFiles: [] };
  }

  public async publishSelected(ids: number[]): Promise<IBulkResult> {
    const result: IBulkResult = { succeeded: [], failed: [] };
    for (const id of ids) {
      try {
        await this._publishOne(id);
        result.succeeded.push(id);
      } catch (caught) {
        const error = toAppError(caught);
        result.failed.push({ id, code: error.code, message: error.rule ?? error.message });
      }
    }
    return result;
  }

  public async withdraw(id: number): Promise<IKnowledgeChange> {
    // "Try again" after a failed move: the status is already Withdrawn and the file is still in the library.
    const article = await this._context.data.knowledge.get(id);
    if (article.status !== 'Withdrawn') {
      await this._demand(id, 'withdraw');
      const withdrawn = await this._context.data.knowledge.update(id, {}, { status: 'Withdrawn' });
      await this._record('Withdrawn', withdrawn, article.status, withdrawn.status);
      await this._notifications.notify({ kind: 'articleWithdrawn', article: withdrawn });
    } else {
      await this._context.demandSupervisor();
    }
    return this._archive(id);
  }

  public async restoreFromArchive(archiveId: number): Promise<IArticle> {
    await this._context.demandSupervisor();
    const old = await this._context.data.knowledge.get(archiveId, true);
    // The restored article is a draft again, so none of its files may be readable for requesters.
    await this._demandNoLeftFiles(old.key);
    const restored = await this._context.data.knowledge.unarchive(archiveId);
    await this._record('Version Restored', restored, 'Withdrawn', restored.status, 'Restored from the archive as a new draft.');
    return restored;
  }

  public async remove(id: number, archived: boolean): Promise<IKnowledgeChange> {
    await this._context.demandSupervisor();
    const { knowledge } = this._context.data;
    const article = await knowledge.get(id, archived);
    if (archived || !article.hasPublishedVersion) {
      if (archived) {
        await this._demandNoLeftFiles(article.key);
      }
      await knowledge.recycle(id, archived);
      await this._record('Article Deleted', article, article.status, '');
      return { isStillVisible: false, remainingFiles: [] };
    }
    // A published article first leaves the index and the library, like a withdrawn one.
    if (article.status !== 'Withdrawn') {
      await knowledge.update(id, {}, { status: 'Withdrawn' });
    }
    const change = await this._archive(id);
    if (change.article && !change.isStillVisible && change.remainingFiles.length === 0) {
      await knowledge.recycle(change.article.id, true);
      await this._record('Article Deleted', article, article.status, '');
      return { ...change, article: undefined };
    }
    return change;
  }

  public async getOpenWork(): Promise<IKnowledgeOpenWork> {
    if ((await this._context.getActor()).role !== 'supervisor') {
      return { stillVisible: [], leftFiles: [] };
    }
    const [visible, cleanup] = await Promise.all([
      this._context.data.knowledge.query({ statuses: ['Withdrawn'], archived: false, pageSize: 50 }),
      this._options.configuration.get('index_cleanup')
    ]);
    return { stillVisible: visible.items, leftFiles: cleanup.files ?? [] };
  }

  public async retryAttachedFiles(articleKey: string): Promise<string[]> {
    await this._context.demandSupervisor();
    const { files = [] } = await this._options.configuration.get('index_cleanup');
    const entry = files.find(item => item.articleKey === articleKey);
    if (!entry) {
      return [];
    }
    const article = await this._context.data.knowledge.getByKey(articleKey);
    if (!article?.isArchived) {
      throw new AppError('not_found', 'The withdrawn article was not found.');
    }
    const fileNames = await this._context.data.knowledge.archiveFiles(article.id);
    await this._rememberFiles({ ...entry, fileNames });
    return fileNames;
  }

  // Versions ---------------------------------------------------------------------------------------------------------

  public async listVersions(id: number): Promise<IArticleVersion[]> {
    await this._context.demandStaff();
    return this._context.data.knowledge.listVersions(id);
  }

  public async getVersionHtml(id: number, version: string): Promise<string> {
    await this._context.demandStaff();
    return sanitizeHtml(await this._context.data.knowledge.getVersionHtml(id, version), { imageOrigin: location.origin });
  }

  public async restoreVersion(id: number, version: string): Promise<IArticle> {
    const article = await this._demand(id, 'restoreVersion');
    const updated = await this._context.data.knowledge.restoreVersion(id, version);
    await this._record('Version Restored', updated, article.version, version);
    return updated;
  }

  public async findPersonalData(html: string, sourceTicketId?: number): Promise<string[]> {
    const text = plainText(html);
    const found = new Set<string>();
    (text.match(/[^\s@<>()[\],;:]+@[^\s@<>()[\],;:]+\.[a-z]{2,}/gi) ?? []).forEach(address => found.add(address));
    // Phone numbers: at least eight digits with the usual separators, but no dates such as 2026-12-25.
    (text.match(/(?:\+|\b)\d[\d\s()/.-]{7,}\d\b/g) ?? [])
      .filter(number => number.replace(/\D/g, '').length >= 8 && !/^\d{4}-\d{2}-\d{2}/.test(number))
      .forEach(number => found.add(number.trim()));
    if (sourceTicketId) {
      try {
        const ticket = await this._context.data.tickets.get(sourceTicketId);
        [ticket.requester, ticket.createdBy, ticket.assignedAgent].forEach(person => {
          if (person?.name && text.toLowerCase().indexOf(person.name.toLowerCase()) >= 0) {
            found.add(person.name);
          }
        });
      } catch (error) {
        logProblem('Read source ticket', error);
      }
    }
    return Array.from(found);
  }

  // Helpers ----------------------------------------------------------------------------------------------------------

  private async _publishOne(id: number): Promise<IArticle> {
    const article = await this._demand(id, 'approve');
    const actor = await this._context.demandSupervisor();
    const updated = await this._context.data.knowledge.publish(id, {
      status: 'Published', publishedAt: this._context.now().toISOString(), rejectionReason: '',
      approvedBy: { id: actor.id, name: actor.name, email: actor.email }
    });
    await this._record('Approved / Published', updated, article.status, updated.status);
    await this._notifications.notify({ kind: 'articleApproved', article: updated });
    return updated;
  }

  private async _archive(id: number): Promise<IKnowledgeChange> {
    try {
      const { article, remainingFiles } = await this._context.data.knowledge.archive(id);
      if (remainingFiles.length > 0) {
        await this._rememberFiles({ articleKey: article.key, title: article.title, fileNames: remainingFiles });
      }
      return { article, isStillVisible: false, remainingFiles };
    } catch (error) {
      logProblem('Move article to the archive', error);
      return { isStillVisible: true, remainingFiles: [] };
    }
  }

  /** The message stays on the knowledge screen of every supervisor until the files are gone. */
  private async _rememberFiles(entry: ILeftFiles): Promise<void> {
    try {
      const cleanup = await this._options.configuration.get('index_cleanup');
      const others = (cleanup.files ?? []).filter(item => item.articleKey !== entry.articleKey);
      await this._options.configuration.set('index_cleanup', { ...cleanup, files: entry.fileNames.length > 0 ? [...others, entry] : others });
    } catch (error) {
      logProblem('Remember attached files', error);
    }
  }

  private async _demandNoLeftFiles(articleKey: string): Promise<void> {
    if ((await this.retryAttachedFiles(articleKey)).length > 0) {
      throw ruleError('attachedFilesLeft');
    }
  }

  private async _afterSubmit(before: IArticle, updated: IArticle, oldStatus: string): Promise<void> {
    await this._record('Submitted for Approval', updated, oldStatus, updated.status);
    await this._notifications.notify({ kind: before.rejectionReason ? 'articleResubmitted' : 'articleSubmitted', article: updated });
  }

  /** The draft exists already: a mark that could not be written must not look like a failed draft. */
  private async _markTicket(ticketId: number): Promise<void> {
    try {
      await this._context.data.tickets.update(ticketId, { knowledgeDraft: 'Yes' });
    } catch (error) {
      logProblem('Mark ticket with its draft', error);
    }
  }

  private async _demand(id: number, action: ArticleAction, reason?: string): Promise<IArticle> {
    const [actor, article] = await Promise.all([this._context.demandStaff(), this._context.data.knowledge.get(id)]);
    demandAllowed(checkArticleAction(article, action, actor as IActor, reason));
    return article;
  }

  private _record(action: ArticleAuditAction, article: IArticle, before: string, after: string, details?: string): Promise<void> {
    return this._audit.record({ ...articleAudit(action, article, before, after, details), articleKey: article.key } as INewAuditEntry);
  }

  /** Requesters get published articles only; the archive is for staff. */
  private async _scoped(query: IArticleQuery): Promise<IArticleQuery> {
    const [actor] = await Promise.all([this._context.getActor(), this._loadCalendar()]);
    return actor.role === 'requester' ? { ...query, statuses: ['Published'], archived: false } : query;
  }

  private _clean(input: Partial<IArticleInput>, isNew: boolean): Partial<IArticleInput> {
    const clean: Partial<IArticleInput> = { ...input };
    if (input.title !== undefined || isNew) {
      clean.title = (input.title ?? '').trim();
      if (!clean.title) {
        throw ruleError('titleRequired');
      }
    }
    if (input.html !== undefined) {
      clean.html = sanitizeHtml(input.html);
      if (isEmptyHtml(clean.html) && !input.document) {
        throw ruleError('emptyText');
      }
    } else if (isNew && !input.document) {
      throw ruleError('emptyText');
    }
    if (clean.html && !input.summary?.trim()) {
      clean.summary = automaticSummary(clean.html);
    }
    const files = [...(input.attachments ?? []), ...(input.document ? [input.document] : [])];
    const isBad = files.some(file => !/\.docx?$/i.test(file.fileName) || file.content.size === 0 || file.content.size > ARTICLE_FILE_LIMITS.maxSizeMb * 1024 * 1024);
    // An article itself must be readable in the app: .doc can only be attached.
    if (isBad || (input.document && !/\.docx$/i.test(input.document.fileName))) {
      throw ruleError('files');
    }
    demandFileCount(input.attachments ?? []);
    return clean;
  }

  /**
   * The summary for the new text when the present one was made by the app and the author did not write another one.
   * Empty for a new Word document: the store makes it from the document when the article is published.
   */
  private async _renewedSummary(article: IArticle, input: Partial<IArticleInput>): Promise<string | undefined> {
    const { knowledge } = this._context.data;
    if (!article.summary || (input.summary !== undefined && input.summary.trim() !== article.summary.trim())) {
      return undefined;
    }
    const { html } = await knowledge.getContent(article.id);
    let isAutomatic = article.summary === automaticSummary(html);
    if (!isAutomatic && article.hasPublishedVersion) {
      // The file was changed in Word: the summary still belongs to the last published text.
      const published = (await knowledge.listVersions(article.id)).find(version => version.isPublished);
      isAutomatic = !!published && article.summary === automaticSummary(await knowledge.getVersionHtml(article.id, published.version));
    }
    return !isAutomatic ? undefined : input.document ? '' : automaticSummary(input.html ?? html);
  }

  private _age(article: IArticle): ReturnType<typeof articleAge> {
    return this._calendar ? articleAge(article, this._calendar, this._context.now()) : 'current';
  }

  private async _loadCalendar(): Promise<void> {
    this._calendar = await this._context.getCalendar();
  }
}

function demandFileCount(files: { fileName: string }[]): void {
  const names = new Set(files.map(file => file.fileName.toLowerCase()));
  if (names.size > ARTICLE_FILE_LIMITS.maxFiles) {
    throw ruleError('files');
  }
}
