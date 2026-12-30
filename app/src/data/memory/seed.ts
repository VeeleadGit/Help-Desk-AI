import type {
  IAgent, IAiSession, IArticle, IArticleVersion, IAttachment, IAuditEntry, ICategory, IDocumentContent, IEmailEntry, IErrorEntry,
  IInspectedSite, INotification, IPerson, IPublicThreadEntry, ISettingsMap, ISourceDocument, ISubCategory, ITicket, ITicketLink,
  IUserStateMap, Role
} from '../../domain';
import type { ISiteInfo, IStoredComment } from '../contracts';

/** A person with roles. In the product, SharePoint groups decide this. */
export interface ISeedPerson extends IPerson {
  roles: Role[];
  isSiteOwner?: boolean;
}

/** An older version with its text, for the version history. Oldest first; the article itself is the newest version. */
export interface ISeedArticleVersion extends IArticleVersion {
  title: string;
  html: string;
}

export interface ISeedArticle extends IArticle {
  html: string;
  versions?: ISeedArticleVersion[];
  /** E-mail addresses that SharePoint permissions let read this file. Missing = everybody. */
  readableBy?: string[];
  attachments?: { fileName: string; url: string }[];
}

/** Content of the in-memory lists. Everything is optional: a missing part is an empty list. */
export interface IMemorySeed {
  people?: ISeedPerson[];
  tickets?: ITicket[];
  links?: ITicketLink[];
  /** By ticket ID. */
  publicThreads?: Record<number, IPublicThreadEntry[]>;
  ticketFiles?: Record<number, IAttachment[]>;
  comments?: IStoredComment[];
  notes?: IStoredComment[];
  articles?: ISeedArticle[];
  categories?: ICategory[];
  subCategories?: ISubCategory[];
  agents?: IAgent[];
  settings?: Partial<ISettingsMap>;
  /** `recipientEmail` is empty for rows that are addressed to a role. */
  notifications?: (INotification & { recipientEmail: string })[];
  audit?: IAuditEntry[];
  aiSessions?: IAiSession[];
  aiConnection?: Record<string, unknown>;
  appSettings?: Record<string, string>;
  emailLog?: (IEmailEntry & { byEmail: string; at: string })[];
  errorLog?: IErrorEntry[];
  /** Other sites of the organization, for the choice of knowledge sources. */
  otherSites?: IInspectedSite[];
  /** Documents in their libraries. `readableBy` missing: everybody. */
  otherDocuments?: ISeedDocument[];
  /** By e-mail address. */
  userState?: Record<string, Partial<IUserStateMap>>;
  site?: Partial<ISiteInfo>;
}

export interface ISeedDocument extends ISourceDocument, IDocumentContent {
  /** E-mail addresses. */
  readableBy?: string[];
}
