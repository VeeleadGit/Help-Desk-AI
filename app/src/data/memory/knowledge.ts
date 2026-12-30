import {
  AppError, type IArticle, type IArticleContent, type IArticleInput, type IArticleQuery, type IArticleVersion, type IPage
} from '../../domain';
import type { IArticleFields, IKnowledgeStore } from '../contracts';
import type { MemoryDatabase } from './MemoryDatabase';
import { clone, contains, inRange, pageOf, sameText } from './paging';
import type { ISeedArticle } from './seed';

interface IStoredVersion extends IArticleVersion {
  html: string;
  article: ISeedArticle;
}

/** Library with drafts (0.1), published versions (1.0) and a staff-only archive. */
export class MemoryKnowledgeStore implements IKnowledgeStore {
  private readonly _versions: Record<string, IStoredVersion[]> = {};

  public constructor(private readonly _db: MemoryDatabase) {
    _db.tables.articles.forEach(article => {
      (article.versions ?? []).forEach(({ html, title, ...version }) => {
        const status = version.isPublished ? 'Published' : 'Draft';
        this._history(article.id).push({ ...version, html, article: { ...clone(article), title, html, status, version: version.version } });
      });
      if (!this._history(article.id).some(version => version.version === article.version)) {
        this._remember(article, article.status === 'Published');
      }
    });
  }

  public query(query: IArticleQuery): Promise<IPage<IArticle>> {
    return this._db.call(() => {
      const page = pageOf(this._find(query), query);
      return { ...page, items: page.items.map(toArticle) };
    });
  }

  public count(query: IArticleQuery): Promise<number> {
    return this._db.call(() => this._find(query).length);
  }

  public get(id: number, archived: boolean = false): Promise<IArticle> {
    return this._db.call(() => toArticle(this._row(id, archived)));
  }

  public getByKey(key: string): Promise<IArticle | undefined> {
    return this._db.call(() => {
      const row = this._readable().find(article => article.key === key);
      return row && toArticle(row);
    });
  }

  public getByUrl(url: string): Promise<IArticle | undefined> {
    return this._db.call(() => this._readable().map(toArticle).find(article => !article.isArchived && article.url === url));
  }

  public getContent(id: number, archived: boolean = false): Promise<IArticleContent> {
    return this._db.call(() => {
      const row = this._row(id, archived);
      return {
        article: toArticle(row),
        html: row.fileType === 'other' ? '' : row.html,
        canDisplay: row.fileType !== 'other',
        attachments: clone(row.attachments ?? [])
      };
    });
  }

  public create(input: IArticleInput): Promise<IArticle> {
    return this._db.call(() => {
      const db = this._db;
      db.demand(db.isStaff);
      const id = db.nextId('articles', db.tables.articles);
      const now = db.now();
      const row: ISeedArticle = {
        id,
        key: newKey(),
        etag: '1',
        title: '',
        summary: '',
        status: 'Draft',
        categoryName: '',
        subCategoryName: '',
        tags: [],
        author: db.me,
        createdAt: now,
        modifiedAt: now,
        rejectionReason: '',
        fileName: `KB-${id}.html`,
        url: '',
        fileType: 'html',
        version: '0.0',
        hasPublishedVersion: false,
        isArchived: false,
        html: '',
        attachments: []
      };
      this._apply(row, input, {});
      row.url = `${db.tables.site.siteUrl}/HD_KnowledgeDocuments/${encodeURIComponent(row.fileName)}`;
      db.tables.articles.push(row);
      this._newVersion(row, false);
      return toArticle(row);
    });
  }

  public update(id: number, input: Partial<IArticleInput>, fields: IArticleFields): Promise<IArticle> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      const row = this._row(id, false);
      this._apply(row, input, fields);
      this._newVersion(row, false);
      return toArticle(row);
    });
  }

  public publish(id: number, fields: IArticleFields): Promise<IArticle> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const row = this._row(id, false);
      this._apply(row, {}, fields);
      row.hasPublishedVersion = true;
      this._newVersion(row, true);
      return toArticle(row);
    });
  }

  public listVersions(id: number): Promise<IArticleVersion[]> {
    return this._db.call(() => {
      this._db.demand(this._db.isStaff);
      this._row(id, false);
      return this._history(id)
        .map(({ version, modifiedAt, modifiedBy, isPublished, comment }) => ({ version, modifiedAt, modifiedBy: { ...modifiedBy }, isPublished, comment }))
        .reverse();
    });
  }

  public getVersionHtml(id: number, version: string): Promise<string> {
    return this._db.call(() => this._version(id, version).html);
  }

  public restoreVersion(id: number, version: string): Promise<IArticle> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const row = this._row(id, false);
      const old = this._version(id, version);
      row.html = old.html;
      row.title = old.article.title;
      row.summary = old.article.summary;
      row.tags = [...old.article.tags];
      row.status = 'Draft';
      this._newVersion(row, false, `Restored from ${version}`);
      return toArticle(row);
    });
  }

  public archive(id: number): Promise<{ article: IArticle; remainingFiles: string[] }> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const row = this._row(id, false);
      row.isArchived = true;
      row.hasPublishedVersion = false;
      return { article: toArticle(row), remainingFiles: [] };
    });
  }

  public archiveFiles(archiveId: number): Promise<string[]> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      this._row(archiveId, true);
      return [];
    });
  }

  public removeAttachment(id: number, fileName: string): Promise<void> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const row = this._row(id, false);
      row.attachments = (row.attachments ?? []).filter(file => !sameText(file.fileName, fileName));
    });
  }

  public unarchive(archiveId: number): Promise<IArticle> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const { articles } = this._db.tables;
      const old = this._row(archiveId, true);
      const draft: ISeedArticle = {
        ...clone(old), id: this._db.nextId('articles', articles), isArchived: false, status: 'Draft', version: '0.0',
        hasPublishedVersion: false, publishedAt: undefined, approvedBy: undefined
      };
      articles.splice(articles.indexOf(old), 1, draft);
      this._newVersion(draft, false);
      return toArticle(draft);
    });
  }

  public recycle(id: number, archived: boolean): Promise<void> {
    return this._db.call(() => {
      this._db.demand(this._db.has('supervisor'));
      const row = this._row(id, archived);
      this._db.tables.articles.splice(this._db.tables.articles.indexOf(row), 1);
    });
  }

  public search(text: string, top: number): Promise<IArticle[]> {
    return this._db.call(() => {
      const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);
      return this._readable()
        .filter(article => !article.isArchived && article.status === 'Published')
        .map(article => {
          const body = `${article.summary} ${article.tags.join(' ')} ${article.html}`.toLowerCase();
          const score = words.reduce((sum, word) =>
            sum + (article.title.toLowerCase().indexOf(word) >= 0 ? 3 : 0) + (body.indexOf(word) >= 0 ? 1 : 0), 0);
          return { article, score };
        })
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, top)
        .map(item => toArticle(item.article));
    });
  }

  /** Requesters see the last published version; staff see the newest one. */
  private _readable(): ISeedArticle[] {
    const { isStaff, tables, user } = this._db;
    const allowed = tables.articles.filter(article => !article.readableBy || article.readableBy.some(email => sameText(email, user.email)));
    if (isStaff) {
      return allowed;
    }
    return allowed
      .filter(article => !article.isArchived && article.hasPublishedVersion)
      .map(article => {
        const published = this._history(article.id).filter(version => version.isPublished).pop();
        return published ? { ...published.article, html: published.html } : article;
      })
      .filter(article => article.status === 'Published');
  }

  private _row(id: number, archived: boolean): ISeedArticle {
    const row = this._readable().find(article => article.id === id && article.isArchived === archived);
    if (!row) {
      throw new AppError('not_found', `Article ${id} was not found.`);
    }
    return row;
  }

  private _find(query: IArticleQuery): ISeedArticle[] {
    const text = query.text?.trim();
    const sortBy = query.sortBy ?? 'modifiedAt';
    const descending = query.sortDescending ?? sortBy !== 'title';
    return this._readable()
      .filter(article => article.isArchived === !!query.archived
        && (!query.statuses?.length || query.statuses.indexOf(article.status) >= 0)
        && (query.categoryId === undefined || article.categoryId === query.categoryId)
        && (query.subCategoryId === undefined || article.subCategoryId === query.subCategoryId)
        && (query.authorEmail === undefined || sameText(article.author.email, query.authorEmail))
        && inRange(article.publishedAt, query.published)
        && inRange(article.modifiedAt, query.modified)
        && (!text || contains(article.title, text) || contains(article.summary, text) || contains(article.tags.join(' '), text)))
      .sort((a, b) => ((a[sortBy] ?? '').localeCompare(b[sortBy] ?? '') || a.id - b.id) * (descending ? -1 : 1));
  }

  private _apply(row: ISeedArticle, input: Partial<IArticleInput>, fields: IArticleFields): void {
    const { reference } = this._names();
    row.title = fields.title ?? input.title ?? row.title;
    row.summary = fields.summary ?? input.summary ?? row.summary;
    row.tags = [...(fields.tags ?? input.tags ?? row.tags)];
    row.status = fields.status ?? row.status;
    row.rejectionReason = fields.rejectionReason ?? row.rejectionReason;
    row.sourceTicketId = input.sourceTicketId ?? row.sourceTicketId;
    if (fields.publishedAt !== undefined) {
      row.publishedAt = fields.publishedAt ?? undefined;
    }
    if (fields.approvedBy !== undefined) {
      row.approvedBy = fields.approvedBy ?? undefined;
    }
    const categoryId = fields.categoryId !== undefined ? fields.categoryId : input.categoryId;
    if (categoryId !== undefined) {
      row.categoryId = categoryId ?? undefined;
      row.categoryName = reference(this._db.tables.categories, categoryId);
    }
    const subCategoryId = fields.subCategoryId !== undefined ? fields.subCategoryId : input.subCategoryId;
    if (subCategoryId !== undefined) {
      row.subCategoryId = subCategoryId ?? undefined;
      row.subCategoryName = reference(this._db.tables.subCategories, subCategoryId);
    }
    if (input.html !== undefined) {
      row.html = input.html;
    }
    if (input.document) {
      row.fileName = input.document.fileName;
      row.fileType = /\.docx$/i.test(row.fileName) ? 'docx' : 'other';
    }
    (input.attachments ?? []).forEach(file => {
      // A file with the same name replaces the old one, as an upload to a library does.
      row.attachments = [...(row.attachments ?? []).filter(old => !sameText(old.fileName, file.fileName)), this._db.storeFile(`HD_KnowledgeDocuments/_files/KB-${row.id}`, file)];
    });
  }

  private _names(): { reference: (rows: { id: number; name: string }[], id: number | null | undefined) => string } {
    return { reference: (rows, id) => rows.find(item => item.id === id)?.name ?? '' };
  }

  private _newVersion(row: ISeedArticle, isMajor: boolean, comment: string = ''): void {
    const [major, minor] = row.version.split('.').map(Number);
    row.version = isMajor ? `${major + 1}.0` : `${major}.${minor + 1}`;
    row.etag = String(Number(row.etag) + 1);
    row.modifiedAt = this._db.now();
    this._remember(row, isMajor, comment);
  }

  private _remember(row: ISeedArticle, isPublished: boolean, comment: string = ''): void {
    this._history(row.id).push({
      version: row.version, modifiedAt: row.modifiedAt, modifiedBy: this._versionAuthor(row), isPublished, comment,
      html: row.html, article: clone(row)
    });
  }

  private _versionAuthor(row: ISeedArticle): IArticle['author'] {
    return this._db.user.id ? this._db.me : row.author;
  }

  private _history(id: number): IStoredVersion[] {
    this._versions[id] = this._versions[id] ?? [];
    return this._versions[id];
  }

  private _version(id: number, version: string): IStoredVersion {
    this._db.demand(this._db.isStaff);
    const found = this._history(id).find(item => item.version === version);
    if (!found) {
      throw new AppError('not_found', `Version ${version} was not found.`);
    }
    return found;
  }
}

function newKey(): string {
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

function toArticle(row: ISeedArticle): IArticle {
  const { html: _html, attachments: _attachments, versions: _versions, readableBy: _readableBy, ...article } = row;
  return clone(article);
}
