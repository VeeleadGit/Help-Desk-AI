import type { IDateRange, IPageRequest, IPerson, IsoDate } from './common';

export type ArticleStatus = 'Draft' | 'In Review' | 'Published' | 'Withdrawn';
export const ARTICLE_STATUSES: readonly ArticleStatus[] = ['Draft', 'In Review', 'Published', 'Withdrawn'];

export interface IArticle {
  /** Changes when the file moves to another library. Use `key` in links. */
  id: number;
  /** GUID that never changes. */
  key: string;
  etag: string;
  title: string;
  summary: string;
  status: ArticleStatus;
  categoryId?: number;
  categoryName: string;
  subCategoryId?: number;
  subCategoryName: string;
  tags: string[];
  author: IPerson;
  createdAt: IsoDate;
  modifiedAt: IsoDate;
  publishedAt?: IsoDate;
  approvedBy?: IPerson;
  sourceTicketId?: number;
  rejectionReason: string;
  fileName: string;
  /** Address of the file on the SharePoint host. */
  url: string;
  fileType: 'html' | 'docx' | 'other';
  /** SharePoint version, for example "3.0". Major versions end in ".0". */
  version: string;
  /** A published version exists, also while a newer draft is edited. */
  hasPublishedVersion: boolean;
  /** In HD_KnowledgeArchive, visible to staff only. */
  isArchived: boolean;
}

export interface IArticleContent {
  article: IArticle;
  /** Sanitised HTML. Empty when the file type cannot be shown. */
  html: string;
  /** False for files that can only be opened, such as .doc. */
  canDisplay: boolean;
  attachments: { fileName: string; url: string }[];
}

export interface IArticleVersion {
  version: string;
  modifiedAt: IsoDate;
  modifiedBy: IPerson;
  isPublished: boolean;
  comment: string;
}

export interface IArticleQuery extends IPageRequest {
  text?: string;
  /** Requesters always receive published articles only, whatever is asked. */
  statuses?: ArticleStatus[];
  categoryId?: number;
  subCategoryId?: number;
  authorEmail?: string;
  archived?: boolean;
  /** PublishDate and Modified. */
  published?: IDateRange;
  modified?: IDateRange;
  sortBy?: 'title' | 'publishedAt' | 'modifiedAt';
  sortDescending?: boolean;
}

export interface IArticleInput {
  title: string;
  summary?: string;
  html?: string;
  /** A Word document instead of `html`. */
  document?: { fileName: string; content: Blob };
  categoryId?: number;
  /** `null` clears the column. */
  subCategoryId?: number | null;
  tags: string[];
  sourceTicketId?: number;
  /** Files to add. A file with the same name replaces the old one. */
  attachments?: { fileName: string; content: Blob }[];
}
