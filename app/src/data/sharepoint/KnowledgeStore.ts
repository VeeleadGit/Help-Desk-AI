import { TextParse, BufferParse } from '@pnp/queryable';
import { SPQueryable } from '@pnp/sp';
import { CheckinType, type IFile } from '@pnp/sp/files';
import type { IFolder } from '@pnp/sp/folders';
import {
  AppError, ARTICLE_STATUSES, type ArticleStatus, type IArticle, type IArticleContent, type IArticleInput, type IArticleQuery,
  type IArticleVersion, type IPage
} from '../../domain';
import { automaticSummary } from '../../rules/articles';
import type { IArticleFields, IKnowledgeStore } from '../contracts';
import { defined, etagOf, type IUserValue, optional, safeFileName, short, toChoice, toKnownPerson, toPerson, userColumns } from './columns';
import { guard, hasCode, orUndefined, translateError } from './errors';
import { and, inRange, type IRow, type IRowQuery, isOneOf, type ISortOrder, ListReader, nothingLeft, text } from './ListReader';
import { FILES_FOLDER, LIST } from './listNames';
import { hasRight, RIGHT, type SharePointSite } from './SharePointSite';
import { articleFromFile, articleToFile, searchWords, slug, toHtml } from './articleFiles';

interface IArticleRow extends IRow {
  ArticleTitle: string | null;
  Summary: string | null;
  ArticleStatus: string | null;
  KBCategory: { Id: number; CategoryName: string | null } | null;
  KBSubCategory: { Id: number; SubCategoryName: string | null } | null;
  Tags: string | null;
  PublishDate: string | null;
  ApprovedBy: IUserValue | null;
  SourceTicketID: number | null;
  RejectionReason: string | null;
  ArticleKey: string | null;
  FileLeafRef: string;
  FileRef: string;
  OData__UIVersionString: string;
  Author: IUserValue;
  Editor: IUserValue | null;
  Created: string;
  Modified: string;
  File?: { UniqueId?: string };
}

interface IFileRow {
  Name: string;
  ServerRelativeUrl: string;
}

interface IVersionInfo {
  ID: number;
  VersionLabel: string;
  Created: string;
  CheckInComment?: string;
  CreatedBy?: { Id: number; Title: string; Email?: string };
}

const EXPAND = ['KBCategory', 'KBSubCategory', 'ApprovedBy', 'Author', 'Editor', 'File'];
const SELECT = [
  'Id', 'ArticleTitle', 'Summary', 'ArticleStatus', 'Tags', 'PublishDate', 'SourceTicketID', 'RejectionReason', 'ArticleKey', 'FileLeafRef',
  'FileRef', 'OData__UIVersionString', 'Created', 'Modified', 'KBCategory/Id', 'KBCategory/CategoryName', 'KBSubCategory/Id',
  'KBSubCategory/SubCategoryName', 'File/UniqueId', ...userColumns('ApprovedBy', 'Author', 'Editor')
];
const APPROVED = 0;

/** Articles are files: columns describe them, minor versions are drafts, approved major versions are what requesters read. */
export class SharePointKnowledgeStore implements IKnowledgeStore {
  private readonly _library: ListReader<IArticleRow>;
  private readonly _archive: ListReader<IArticleRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._library = new ListReader(_site, LIST.knowledge, SELECT, EXPAND);
    this._archive = new ListReader(_site, LIST.archive, SELECT, EXPAND);
  }

  // Reading ----------------------------------------------------------------------------------------------------------

  public query(query: IArticleQuery): Promise<IPage<IArticle>> {
    return guard(async () => {
      const rows = await this._rowQuery(query);
      if (!rows) {
        return { items: [] };
      }
      const page = await this._reader(query.archived).sortedPage(rows, query, sortOrder(query));
      return { ...page, items: page.items.map(row => this._toArticle(row, !!query.archived)) };
    });
  }

  public count(query: IArticleQuery): Promise<number> {
    return guard(async () => {
      const rows = await this._rowQuery(query);
      return rows ? this._reader(query.archived).count(rows, { select: MATCH_COLUMNS }) : 0;
    });
  }

  public get(id: number, archived: boolean = false): Promise<IArticle> {
    return guard(async () => this._toArticle(await this._row(id, archived), archived));
  }

  public getByKey(key: string): Promise<IArticle | undefined> {
    return guard(async () => {
      if (!/^[0-9a-f-]{36}$/i.test(key)) {
        return undefined;
      }
      const filter = `ArticleKey eq ${text(key)}`;
      const [found] = await this._library.all({ filter, matches: isArticle });
      if (found) {
        return this._toArticle(found, false);
      }
      // A file uploaded with SharePoint has no key of ours before it is published; until then its own ID is the key.
      const uploaded = await orUndefined(this._site.web.getFileById(key).listItemAllFields.select('Id', 'ArticleKey')()) as
        { Id?: number; ArticleKey?: string | null } | undefined;
      const row = uploaded?.Id && !uploaded.ArticleKey ? await orUndefined(this._row(uploaded.Id, false)) : undefined;
      if (row && keyOf(row) === key.toLowerCase()) {
        return this._toArticle(row, false);
      }
      if (!(await this._site.getLists())[LIST.archive]) {
        return undefined;
      }
      const [withdrawn] = await this._archive.all({ filter, matches: isArticle });
      return withdrawn && this._toArticle(withdrawn, true);
    });
  }

  public getByUrl(url: string): Promise<IArticle | undefined> {
    return guard(async () => {
      const { path } = await this._site.getListInfo(LIST.knowledge);
      const file = decodeURIComponent(new URL(url).pathname);
      if (file.toLowerCase().indexOf(`${path.toLowerCase()}/`) !== 0) {
        return undefined;
      }
      const item = await orUndefined(this._site.web.getFileByServerRelativePath(file).listItemAllFields.select('Id')()) as { Id?: number } | undefined;
      const row = item?.Id ? await orUndefined(this._row(item.Id, false)) : undefined;
      return row && this._toArticle(row, false);
    });
  }

  public getContent(id: number, archived: boolean = false): Promise<IArticleContent> {
    return guard(async () => {
      const row = await this._row(id, archived);
      const [html, attachments] = await Promise.all([this._readHtml(row), this._listFiles(archived, keyOf(row))]);
      return {
        article: this._toArticle(row, archived),
        html: html ?? '',
        canDisplay: html !== undefined,
        attachments: attachments.map(file => ({ fileName: file.Name, url: this._site.toUrl(file.ServerRelativeUrl) }))
      };
    });
  }

  public search(query: string, top: number): Promise<IArticle[]> {
    return guard(async () => {
      const words = searchWords(query);
      if (words.length === 0) {
        return [];
      }
      const { path } = await this._site.getListInfo(LIST.knowledge);
      const library = this._site.toUrl(path);
      const { PrimarySearchResults: hits } = await this._site.sp.search({
        Querytext: `(${words.map(word => `"${word}"`).join(' OR ')}) path:"${library}" -path:"${library}/${FILES_FOLDER}"`,
        SelectProperties: ['ListItemID', 'Path'], RowLimit: Math.min(50, top * 2), TrimDuplicates: false
      });
      const ids = (hits as unknown as { ListItemID?: string }[]).map(hit => Number(hit.ListItemID)).filter(id => id > 0);
      // The index can be older than the library, so every hit is read as the current user before it is shown.
      const rows = await this._library.byIds(ids, `ArticleStatus eq 'Published'`);
      return rows.filter(isArticle).slice(0, top).map(row => this._toArticle(row, false));
    });
  }

  // Drafts -----------------------------------------------------------------------------------------------------------

  public create(input: IArticleInput): Promise<IArticle> {
    return guard(async () => {
      const key = crypto.randomUUID();
      const { path } = await this._site.getListInfo(LIST.knowledge);
      const ending = input.document ? endingOf(input.document.fileName) || '.docx' : '.html';
      const file = await this._addFile(
        path, `${slug(input.title)}-${key.slice(0, 8)}${ending}`, input.document?.content ?? articleToFile(input.title, input.html ?? ''), false
      );
      const id = await this._itemId(file);
      const { items } = await this._site.getList(LIST.knowledge);
      await items.getById(id).update({ ...(await this._columns(input, { status: 'Draft' })), ArticleKey: key });
      await this._addAttachedFiles(key, input.attachments);
      return this._toArticle(await this._row(id, false), false);
    });
  }

  public update(id: number, input: Partial<IArticleInput>, fields: IArticleFields): Promise<IArticle> {
    return guard(async () => {
      await this._change(await this._row(id, false), input, fields);
      return this._toArticle(await this._row(id, false), false);
    });
  }

  public removeAttachment(id: number, fileName: string): Promise<void> {
    return guard(async () => {
      const files = await this._listFiles(false, keyOf(await this._row(id, false)));
      const file = files.find(item => item.Name.toLowerCase() === fileName.toLowerCase());
      if (file) {
        await this._file(file.ServerRelativeUrl).recycle();
      }
    });
  }

  // Publishing -------------------------------------------------------------------------------------------------------

  public publish(id: number, fields: IArticleFields): Promise<IArticle> {
    return guard(async () => {
      const row = await this._row(id, false);
      const summary = row.Summary?.trim() ? undefined : automaticSummary((await this._readHtml(row)) ?? '');
      await this._change(row, {}, { summary, ...fields });
      const key = keyOf(row);
      const attached = await this._listFiles(false, key);
      if (attached.length > 0) {
        await this._approveFolder(await this._filesPath(false));
        await this._approveFolder(await this._filesPath(false, key));
      }
      // The files first: an article that everybody can read must not point to files that nobody can open.
      for (const file of attached) {
        await this._publishFile(this._file(file.ServerRelativeUrl));
      }
      await this._publishFile(this._file(row.FileRef));
      return this._toArticle(await this._row(id, false), false);
    });
  }

  public archive(id: number): Promise<{ article: IArticle; remainingFiles: string[] }> {
    return guard(async () => {
      const row = await this._row(id, false);
      const key = keyOf(row);
      const attached = await this._listFiles(false, key);
      const { path } = await this._site.getListInfo(LIST.archive);
      const target = `${path}/${uniqueName(row.FileLeafRef, key)}`;
      await this._move(row.FileRef, target);
      // From here on the article is out of reach for requesters, so no failure may look as if it were still visible.
      try {
        const archivedId = await this._describeArchived(target, row);
        const remainingFiles = await this._moveAttachedFiles(key);
        return { article: this._toArticle(await this._row(archivedId, true), true), remainingFiles };
      } catch (error) {
        console.warn(`[Helpdesk] Describe archived article: ${translateError(error).code}`);
        const left = await this._listFiles(false, key).catch(() => attached);
        return {
          article: { ...this._toArticle({ ...row, ArticleStatus: 'Withdrawn', FileRef: target }, true), id: 0 }, remainingFiles: left.map(file => file.Name)
        };
      }
    });
  }

  public archiveFiles(archiveId: number): Promise<string[]> {
    return guard(async () => this._moveAttachedFiles(keyOf(await this._row(archiveId, true))));
  }

  public unarchive(archiveId: number): Promise<IArticle> {
    return guard(async () => {
      const old = await this._row(archiveId, true);
      const key = keyOf(old);
      const { path } = await this._site.getListInfo(LIST.knowledge);
      // New files on purpose: a move would bring the old approved version back into sight before the new approval.
      const file = await this._addFile(path, old.FileLeafRef, await this._file(old.FileRef).getBlob(), true);
      const id = await this._itemId(file);
      const { items } = await this._site.getList(LIST.knowledge);
      await items.getById(id).update({
        ArticleTitle: titleOf(old), Summary: old.Summary, ArticleStatus: 'Draft', KBCategoryId: old.KBCategory?.Id || null,
        KBSubCategoryId: old.KBSubCategory?.Id || null, Tags: old.Tags, SourceTicketID: old.SourceTicketID, ArticleKey: key
      });
      for (const attached of await this._listFiles(true, key)) {
        await this._addAttachedFiles(key, [{ fileName: attached.Name, content: await this._file(attached.ServerRelativeUrl).getBlob() }]);
      }
      await this._recycle(old, true);
      return this._toArticle(await this._row(id, false), false);
    });
  }

  public recycle(id: number, archived: boolean): Promise<void> {
    return guard(async () => this._recycle(await this._row(id, archived), archived));
  }

  // Versions ---------------------------------------------------------------------------------------------------------

  public listVersions(id: number): Promise<IArticleVersion[]> {
    return guard(async () => {
      const row = await this._row(id, false);
      const file = this._file(row.FileRef);
      const [older, current] = await Promise.all([
        file.versions.select('ID', 'VersionLabel', 'Created', 'CheckInComment', 'CreatedBy/Id', 'CreatedBy/Title', 'CreatedBy/Email')
          .expand('CreatedBy')() as unknown as Promise<IVersionInfo[]>,
        file.select('CheckInComment')() as unknown as Promise<{ CheckInComment?: string }>
      ]);
      const versions = older
        .filter(version => version.VersionLabel !== row.OData__UIVersionString)
        .map((version): IArticleVersion => ({
          version: version.VersionLabel,
          modifiedAt: version.Created,
          modifiedBy: { id: version.CreatedBy?.Id ?? 0, name: version.CreatedBy?.Title ?? '', email: version.CreatedBy?.Email ?? '' },
          isPublished: isMajor(version.VersionLabel),
          comment: version.CheckInComment ?? ''
        }));
      versions.push({
        version: row.OData__UIVersionString, modifiedAt: row.Modified, modifiedBy: toKnownPerson(row.Editor),
        isPublished: isMajor(row.OData__UIVersionString), comment: current.CheckInComment ?? ''
      });
      return versions.sort((a, b) => versionId(b.version) - versionId(a.version));
    });
  }

  public getVersionHtml(id: number, version: string): Promise<string> {
    return guard(async () => {
      const row = await this._row(id, false);
      if (row.OData__UIVersionString === version) {
        return (await this._readHtml(row)) ?? '';
      }
      const content = SPQueryable(this._file(row.FileRef).versions.getById(versionId(version)), '$value');
      const type = typeOf(row.FileLeafRef);
      if (type === 'docx') {
        return toHtml(await content.using(BufferParse())() as ArrayBuffer);
      }
      return type === 'html' ? articleFromFile(await content.using(TextParse())() as string) : '';
    });
  }

  public restoreVersion(id: number, version: string): Promise<IArticle> {
    return guard(async () => {
      const row = await this._row(id, false);
      await this._file(row.FileRef).versions.restoreByLabel(version);
      // The old columns came back too, so status and approval must be taken away again before anybody publishes.
      const restored = await this._row(id, false);
      await this._change({ ...restored, ArticleKey: keyOf(row) }, {}, { status: 'Draft', approvedBy: null, rejectionReason: '' }, `Restored from ${version}`);
      return this._toArticle(await this._row(id, false), false);
    });
  }

  /** SharePoint takes columns along if both libraries have them. Writing them again makes this independent of it. */
  private async _describeArchived(path: string, row: IArticleRow): Promise<number> {
    const id = await this._itemId(this._file(path));
    const { items } = await this._site.getList(LIST.archive);
    await items.getById(id).update({
      ArticleTitle: titleOf(row), Summary: row.Summary, ArticleStatus: 'Withdrawn', KBCategoryId: row.KBCategory?.Id || null,
      KBSubCategoryId: row.KBSubCategory?.Id || null, Tags: row.Tags, PublishDate: row.PublishDate, ApprovedById: row.ApprovedBy?.Id || null,
      SourceTicketID: row.SourceTicketID, RejectionReason: row.RejectionReason, ArticleKey: keyOf(row)
    });
    return id;
  }

  // Rows -------------------------------------------------------------------------------------------------------------

  private _reader(archived: boolean | undefined): ListReader<IArticleRow> {
    return archived ? this._archive : this._library;
  }

  private async _row(id: number, archived: boolean): Promise<IArticleRow> {
    const row = await this._reader(archived).byId(id);
    if (!isArticle(row)) {
      throw new AppError('not_found', 'This is not an article.');
    }
    return row;
  }

  /** `undefined` when nothing can match. */
  private async _rowQuery(query: IArticleQuery): Promise<IRowQuery<IArticleRow> | undefined> {
    const {
      archived: _archived, pageSize: _pageSize, cursor: _cursor, sortBy: _sortBy, sortDescending: _sortDescending, text: _text, statuses: _statuses,
      categoryId, subCategoryId, authorEmail, published, modified, ...rest
    } = query;
    nothingLeft(rest);
    const author = authorEmail === undefined ? undefined : await this._site.users.findByEmail(authorEmail);
    if (authorEmail !== undefined && !author) {
      return undefined;
    }
    const notes = (await this._site.getLists())[LIST.notes];
    const statuses: readonly ArticleStatus[] | undefined = hasRight(notes?.rights, RIGHT.viewItems) ? query.statuses : ['Published'];
    const search = query.text?.trim().toLowerCase();
    return {
      filter: and(
        statuses?.length
          // A file uploaded with SharePoint has no status yet: staff see it as a draft.
          ? `${isOneOf('ArticleStatus', statuses)}${statuses.indexOf('Draft') >= 0 ? ' or ArticleStatus eq null' : ''}` : undefined,
        categoryId === undefined ? undefined : `KBCategoryId eq ${categoryId}`,
        subCategoryId === undefined ? undefined : `KBSubCategoryId eq ${subCategoryId}`,
        author && `AuthorId eq ${author.id}`,
        inRange('PublishDate', published),
        inRange('Modified', modified),
        'FSObjType eq 0'
      ),
      matches: row => isArticle(row)
        && (!search || `${titleOf(row)}\n${row.Summary ?? ''}\n${row.Tags ?? ''}`.toLowerCase().indexOf(search) >= 0)
    };
  }

  private async _columns(input: Partial<IArticleInput>, fields: IArticleFields): Promise<Record<string, unknown>> {
    const title = fields.title ?? input.title;
    const tags = fields.tags ?? input.tags;
    return defined({
      ArticleTitle: title === undefined ? undefined : short(title),
      Summary: fields.summary ?? input.summary,
      ArticleStatus: fields.status,
      KBCategoryId: fields.categoryId !== undefined ? fields.categoryId : input.categoryId,
      KBSubCategoryId: fields.subCategoryId !== undefined ? fields.subCategoryId : input.subCategoryId,
      Tags: tags && short(tags.map(tag => tag.replace(/,/g, ' ').trim()).filter(Boolean).join(', ')),
      SourceTicketID: input.sourceTicketId,
      PublishDate: fields.publishedAt,
      ApprovedById: fields.approvedBy && (await this._site.users.idOf(fields.approvedBy)),
      ...(fields.approvedBy === null ? { ApprovedById: null } : {}),
      RejectionReason: fields.rejectionReason
    });
  }

  private _toArticle(row: IArticleRow, isArchived: boolean): IArticle {
    const version = row.OData__UIVersionString;
    return {
      id: row.Id,
      key: keyOf(row),
      etag: etagOf(row),
      title: titleOf(row),
      summary: row.Summary ?? '',
      status: toChoice(row.ArticleStatus, ARTICLE_STATUSES, isArchived ? 'Withdrawn' : 'Draft'),
      categoryId: row.KBCategory?.Id || undefined,
      categoryName: row.KBCategory?.CategoryName ?? '',
      subCategoryId: row.KBSubCategory?.Id || undefined,
      subCategoryName: row.KBSubCategory?.SubCategoryName ?? '',
      tags: (row.Tags ?? '').split(/[,;]/).map(tag => tag.trim()).filter(Boolean),
      author: toKnownPerson(row.Author),
      createdAt: row.Created,
      modifiedAt: row.Modified,
      publishedAt: optional(row.PublishDate),
      approvedBy: toPerson(row.ApprovedBy),
      sourceTicketId: row.SourceTicketID || undefined,
      rejectionReason: row.RejectionReason ?? '',
      fileName: row.FileLeafRef,
      url: this._site.toUrl(row.FileRef),
      fileType: typeOf(row.FileLeafRef),
      version,
      hasPublishedVersion: !isArchived && Number(version.split('.')[0]) >= 1,
      isArchived
    };
  }

  // Files ------------------------------------------------------------------------------------------------------------

  private _file(path: string): IFile {
    return this._site.web.getFileByServerRelativePath(path);
  }

  private _folder(path: string): IFolder {
    return this._site.web.getFolderByServerRelativePath(path);
  }

  private async _filesPath(archived: boolean, key?: string): Promise<string> {
    const { path } = await this._site.getListInfo(archived ? LIST.archive : LIST.knowledge);
    return `${path}/${FILES_FOLDER}${key ? `/${key}` : ''}`;
  }

  private async _itemId(file: IFile): Promise<number> {
    return (await file.listItemAllFields.select('Id')() as unknown as { Id: number }).Id;
  }

  private async _addFile(folder: string, name: string, content: Blob, overwrite: boolean): Promise<IFile> {
    const row = await this._folder(folder).files.addUsingPath(name, content, { Overwrite: overwrite }) as unknown as IFileRow;
    return this._file(row.ServerRelativeUrl);
  }

  /** `undefined` for files that can only be opened. */
  private async _readHtml(row: IArticleRow): Promise<string | undefined> {
    switch (typeOf(row.FileLeafRef)) {
      case 'html': return articleFromFile(await this._file(row.FileRef).getText());
      case 'docx': return toHtml(await this._file(row.FileRef).getBuffer());
      default: return undefined;
    }
  }

  /**
   * Content and columns as one new draft: checked out, changed, checked in. If a step fails, nothing remains changed.
   * While somebody else has the file open, SharePoint refuses and the caller receives `conflict`.
   */
  private async _change(row: IArticleRow, input: Partial<IArticleInput>, fields: IArticleFields, comment: string = ''): Promise<void> {
    const columns: Record<string, unknown> = { ...(await this._columns(input, fields)), ArticleKey: keyOf(row) };
    if (!row.ArticleTitle && !columns.ArticleTitle) {
      columns.ArticleTitle = short(titleOf(row));
    }
    const content = input.document?.content ?? (input.html === undefined ? undefined : articleToFile(input.title ?? titleOf(row), input.html));
    if (content) {
      const ending = input.document ? endingOf(input.document.fileName) || '.docx' : '.html';
      if (ending !== endingOf(row.FileLeafRef) && !(ending === '.html' && typeOf(row.FileLeafRef) === 'html')) {
        columns.FileLeafRef = `${row.FileLeafRef.replace(/\.[^.]+$/, '')}${ending}`;
      }
    }
    const { items } = await this._site.getList(LIST.knowledge);
    const file = this._file(row.FileRef);
    await file.checkout();
    let path = row.FileRef;
    try {
      await this._demandNoHiddenDraft(row);
      if (content) {
        await file.setContent(content);
      }
      await items.getById(row.Id).update(columns);
      if (columns.FileLeafRef) {
        path = `${row.FileRef.slice(0, row.FileRef.lastIndexOf('/'))}/${columns.FileLeafRef}`;
      }
      await this._file(path).checkin(comment, CheckinType.Minor);
    } catch (error) {
      await this._file(path).undoCheckout().catch(() => undefined);
      throw error;
    }
    await this._addAttachedFiles(keyOf(row), input.attachments);
  }

  /**
   * An agent does not see the draft that a colleague made of a published article, and would replace it unnoticed. Whoever
   * has checked the file out sees its real version number: one step further is this checkout, more is somebody's draft.
   */
  private async _demandNoHiddenDraft(row: IArticleRow): Promise<void> {
    const { MajorVersion, MinorVersion } = await this._file(row.FileRef).select('MajorVersion', 'MinorVersion')() as unknown as
      { MajorVersion: number; MinorVersion: number };
    const [major, minor] = row.OData__UIVersionString.split('.').map(Number);
    if (MajorVersion !== major || MinorVersion > minor + 1) {
      throw new AppError('conflict', 'Somebody else has a newer draft of this article.');
    }
  }

  /** Publishes the newest draft and approves it. Safe to repeat after an interruption. */
  private async _publishFile(file: IFile): Promise<void> {
    const { MinorVersion } = await file.select('MinorVersion')() as unknown as { MinorVersion: number };
    if (MinorVersion > 0) {
      await file.publish();
    }
    const item = await file.listItemAllFields.select('OData__ModerationStatus')() as unknown as { OData__ModerationStatus: number };
    if (item.OData__ModerationStatus !== APPROVED) {
      await file.approve();
    }
  }

  /** With content approval on, a new folder is hidden from readers, too. */
  private async _approveFolder(path: string): Promise<void> {
    const item = await this._folder(path).listItemAllFields.select('Id', 'OData__ModerationStatus')() as unknown as
      { Id: number; OData__ModerationStatus: number };
    if (item.OData__ModerationStatus !== APPROVED) {
      await (await this._site.getList(LIST.knowledge)).items.getById(item.Id).update({ OData__ModerationStatus: APPROVED });
    }
  }

  private async _move(from: string, to: string): Promise<void> {
    await this._file(from).moveByPath(this._site.origin + to, true, { KeepBoth: false, ShouldBypassSharedLocks: true, RetainEditorAndModifiedOnMove: true });
  }

  private async _listFiles(archived: boolean, key: string): Promise<IFileRow[]> {
    const files = this._folder(await this._filesPath(archived, key)).files.select('Name', 'ServerRelativeUrl')() as unknown as Promise<IFileRow[]>;
    return (await orUndefined(files)) ?? [];
  }

  private async _ensureFilesFolder(archived: boolean, key: string): Promise<string> {
    for (const path of [await this._filesPath(archived), await this._filesPath(archived, key)]) {
      if (!(await orUndefined(this._folder(path).select('Name')()))) {
        try {
          await this._site.web.folders.addUsingPath(path);
        } catch (error) {
          // Somebody else created it a moment ago.
          if (!hasCode(error, 'conflict')) {
            throw error;
          }
        }
      }
    }
    return this._filesPath(archived, key);
  }

  private async _addAttachedFiles(key: string, files: { fileName: string; content: Blob }[] | undefined): Promise<void> {
    if (files?.length) {
      const folder = await this._ensureFilesFolder(false, key);
      for (const file of files) {
        await this._addFile(folder, safeFileName(file.fileName), file.content, true);
      }
    }
  }

  /** Returns the names of files that could not be moved. */
  private async _moveAttachedFiles(key: string): Promise<string[]> {
    const files = await this._listFiles(false, key);
    if (files.length === 0) {
      return [];
    }
    const remaining: string[] = [];
    try {
      const target = await this._ensureFilesFolder(true, key);
      for (const file of files) {
        await this._move(file.ServerRelativeUrl, `${target}/${file.Name}`).catch(() => remaining.push(file.Name));
      }
    } catch {
      return files.map(file => file.Name);
    }
    if (remaining.length === 0) {
      await this._folder(await this._filesPath(false, key)).recycle().catch(() => undefined);
    }
    return remaining;
  }

  /** The files first: if a step fails, the article is still listed and the action can be repeated. */
  private async _recycle(row: IArticleRow, archived: boolean): Promise<void> {
    const folder = await this._filesPath(archived, keyOf(row));
    if ((await this._listFiles(archived, keyOf(row))).length > 0) {
      await this._folder(folder).recycle();
    }
    await this._file(row.FileRef).recycle();
  }
}

const MATCH_COLUMNS = ['ArticleTitle', 'Summary', 'Tags', 'FileRef', 'FileLeafRef'];

function sortOrder(query: IArticleQuery): ISortOrder<IArticleRow> {
  const sortBy = query.sortBy ?? 'modifiedAt';
  const direction = (query.sortDescending ?? sortBy !== 'title') ? -1 : 1;
  const column = sortBy === 'publishedAt' ? 'PublishDate' : 'Modified';
  return {
    name: `${sortBy}:${direction}:${query.text?.trim().toLowerCase() ?? ''}`,
    select: [...MATCH_COLUMNS, 'PublishDate', 'Modified'],
    compare: (a, b) => ((sortBy === 'title' ? titleOf(a).localeCompare(titleOf(b)) : (a[column] ?? '').localeCompare(b[column] ?? '')) || a.Id - b.Id) * direction
  };
}

/** Attached files and folders are never articles. */
function isArticle(row: IArticleRow): boolean {
  return row.FileRef.indexOf(`/${FILES_FOLDER}/`) < 0 && row.FileRef.slice(-FILES_FOLDER.length - 1) !== `/${FILES_FOLDER}`;
}

function keyOf(row: Pick<IArticleRow, 'ArticleKey' | 'File'>): string {
  return (row.ArticleKey || row.File?.UniqueId || '').toLowerCase();
}

function titleOf(row: Pick<IArticleRow, 'ArticleTitle' | 'FileLeafRef'>): string {
  return row.ArticleTitle?.trim() || row.FileLeafRef.replace(/\.[^.]+$/, '');
}

function endingOf(fileName: string): string {
  return /\.[^.]+$/.exec(fileName)?.[0].toLowerCase() ?? '';
}

function typeOf(fileName: string): IArticle['fileType'] {
  const ending = endingOf(fileName);
  return ending === '.docx' ? 'docx' : ending === '.html' || ending === '.htm' ? 'html' : 'other';
}

function isMajor(version: string): boolean {
  return /\.0$/.test(version);
}

/** SharePoint numbers versions as major times 512 plus minor. */
function versionId(version: string): number {
  const [major, minor] = version.split('.').map(Number);
  return major * 512 + (minor || 0);
}

/** Two withdrawn articles can have the same file name. */
function uniqueName(fileName: string, key: string): string {
  const mark = key.slice(0, 8);
  return fileName.indexOf(mark) >= 0 ? fileName : `${fileName.replace(/\.[^.]+$/, '')}-${mark}${endingOf(fileName)}`;
}
