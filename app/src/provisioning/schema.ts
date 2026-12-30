/**
 * The data structure as data: every list with its columns, indexes and settings (design/05-data-model.md).
 * A new column needs an entry here, a label in `src/loc/columns.ts` and a higher `SCHEMA_VERSION`; Setup does the rest.
 * Never rename or remove an entry: installed sites keep their columns.
 */
import {
  AGENT_AVAILABILITIES, AI_SESSION_OUTCOMES, ARTICLE_STATUSES, AUDIT_ACTIONS, NOTIFICATION_EVENTS, SOURCE_CHANNELS, TICKET_PRIORITIES,
  TICKET_STATUSES, TICKET_TYPES
} from '../domain';
import { LIST, type ListName } from '../data/sharepoint/listNames';

/** 6: tighter rights, no new columns. The admin sees a notice and applies it with one click. */
export const SCHEMA_VERSION = 6;
/**
 * Older data lacks columns that the app reads in every request. The site then goes through the setup window again, which adds
 * only the missing parts. A later version whose new columns can wait raises `SCHEMA_VERSION` alone.
 */
export const OLDEST_USABLE_VERSION = 2;

export type ColumnType = 'text' | 'note' | 'richNote' | 'number' | 'date' | 'yesNo' | 'person' | 'choice' | 'lookup' | 'lookups';

export interface IColumn {
  /** Internal name, exactly as created. */
  name: string;
  type: ColumnType;
  isIndexed?: boolean;
  choices?: readonly string[];
  defaultValue?: string;
  target?: { list: ListName; column: string };
  /** Fixed ID of a site column. Site columns can later be offered as search filters. */
  siteColumnId?: string;
}

export interface IListSchema {
  name: ListName;
  kind: 'list' | 'library';
  columns: IColumn[];
  /** Columns that SharePoint creates by itself and that the app filters by. */
  systemIndexes: string[];
  /** People see and change only what they created, unless they may override list behaviours. */
  isOwnItemsOnly?: boolean;
  /** Administrators open this list in SharePoint, so its columns stand in the standard view. */
  isReadInSharePoint?: boolean;
  hasVersions: boolean;
  /** Drafts and approval, for the library that requesters read. */
  hasApproval?: boolean;
  /** Only published knowledge may appear in SharePoint and Microsoft 365 search. */
  isSearchable?: boolean;
}

const text = (name: string, isIndexed?: boolean): IColumn => ({ name, type: 'text', isIndexed });
const note = (name: string): IColumn => ({ name, type: 'note' });
const richNote = (name: string): IColumn => ({ name, type: 'richNote' });
const number = (name: string, isIndexed?: boolean): IColumn => ({ name, type: 'number', isIndexed });
const date = (name: string, isIndexed?: boolean): IColumn => ({ name, type: 'date', isIndexed });
const yesNo = (name: string, isOn: boolean = false, isIndexed?: boolean): IColumn => ({ name, type: 'yesNo', defaultValue: isOn ? '1' : '0', isIndexed });
const person = (name: string, isIndexed?: boolean): IColumn => ({ name, type: 'person', isIndexed });
const choice = (name: string, choices: readonly string[], defaultValue?: string, isIndexed?: boolean): IColumn =>
  ({ name, type: 'choice', choices, defaultValue, isIndexed });
const lookup = (name: string, list: ListName, column: string, isIndexed?: boolean): IColumn =>
  ({ name, type: 'lookup', target: { list, column }, isIndexed });

const toCategory = (name: string, isIndexed?: boolean): IColumn => lookup(name, LIST.categories, 'CategoryName', isIndexed);
const toSubCategory = (name: string): IColumn => lookup(name, LIST.subCategories, 'SubCategoryName');
const toTicket = (name: string): IColumn => lookup(name, LIST.tickets, 'Title');
/**
 * The ticket again as a plain number. SharePoint does not use an index on a lookup column to stay below its limit of
 * 5,000 rows, so the lookup alone would make a large list slow. The lookup stays for people who open the list itself.
 */
const TICKET_REF = number('TicketRef', true);
const site = (column: IColumn, siteColumnId: string): IColumn => ({ ...column, siteColumnId });

const articleColumns: IColumn[] = [
  site(text('ArticleTitle'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1001'),
  site(note('Summary'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1002'),
  site(choice('ArticleStatus', ARTICLE_STATUSES), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1003'),
  toCategory('KBCategory', true),
  toSubCategory('KBSubCategory'),
  site(text('Tags'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1004'),
  site(date('PublishDate'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1005'),
  person('ApprovedBy'),
  site(number('SourceTicketID'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1006'),
  site(text('AttachmentUrl'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1007'),
  site(note('RejectionReason'), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1008'),
  site(text('ArticleKey', true), 'b1f6a0d1-6d2f-4a55-9c1e-7b0f3a5e1009')
];

/** In an order in which they can be created. Lookup columns follow when all lists exist. */
export const SCHEMA: readonly IListSchema[] = [
  {
    name: LIST.categories, kind: 'list', hasVersions: true, systemIndexes: [],
    columns: [
      text('CategoryName', true), note('CategoryDescription'), text('IconName'), number('SortOrder'), yesNo('IsActive', true),
      person('DefaultAgent'), number('Stage'),
      { name: 'SubCategory', type: 'lookups', target: { list: LIST.subCategories, column: 'SubCategoryName' } }
    ]
  },
  {
    name: LIST.subCategories, kind: 'list', hasVersions: true, systemIndexes: [],
    columns: [text('SubCategoryName'), toCategory('ParentCategory'), yesNo('IsActive', true)]
  },
  {
    name: LIST.agents, kind: 'list', hasVersions: true, systemIndexes: [],
    columns: [
      person('Agent'), choice('AvailabilityStatus', AGENT_AVAILABILITIES, 'Available'), text('Specializations'), number('MaxOpenTickets'),
      yesNo('IsActive', true)
    ]
  },
  { name: LIST.config, kind: 'list', hasVersions: true, systemIndexes: ['Title'], columns: [note('ConfigValue')] },
  { name: LIST.aiConnection, kind: 'list', hasVersions: true, systemIndexes: [], columns: [note('ConfigValue')] },
  // One readable row per value, so that an administrator sees and can change the addresses.
  { name: LIST.appSettings, kind: 'list', hasVersions: true, isReadInSharePoint: true, systemIndexes: ['Title'], columns: [note('SettingValue'), note('SettingDescription')] },
  {
    // "Own items" is set before anybody receives access.
    name: LIST.tickets, kind: 'list', hasVersions: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      richNote('Description'), choice('Priority', TICKET_PRIORITIES, 'Medium'), choice('Status', TICKET_STATUSES, 'New', true),
      choice('TicketType', TICKET_TYPES, 'Incident'), text('RequesterEmail', true), person('Requester'), person('AssignedAgent', true),
      toCategory('Department', true), toSubCategory('SubCategory'), date('CreatedDate', true), date('AssignedDate'), date('InProgressDate'),
      date('ResolvedDate', true), date('ClosedDate', true), date('SLADueDate', true), date('FirstReplyDue'), date('FirstReplyDate'), yesNo('IsEscalated'), number('ReopenCount'), richNote('ResolutionNotes'),
      note('SatisfactionComment'), choice('SourceChannel', SOURCE_CHANNELS, 'Portal'), yesNo('AIResolutionShown'), note('AIResolutionText'),
      number('MergedIntoTicketID', true), number('MergedTicketCount'), text('TicketID0'), choice('ConvertToKB', ['Pending', 'Yes', 'No']),
      note('PublicThread'), number('SatisfactionScore'), date('PendingSince'), person('RaisedFor'), text('RaisedForEmail'),
      text('SourceTicketNumber', true)
    ]
  },
  {
    name: LIST.links, kind: 'list', hasVersions: true, systemIndexes: [],
    columns: [
      number('PrimaryTicketId', true), number('LinkedTicketId', true), choice('Kind', ['merge', 'raisedFor']), person('ExpectedPerson'),
      date('LinkedAt'), date('CopiedUntil'), text('MirroredStatus'), yesNo('IsOpen', true, true)
    ]
  },
  {
    name: LIST.comments, kind: 'list', hasVersions: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      toTicket('TicketLookup'), TICKET_REF, richNote('CommentText'), date('CommentDate'), person('CommentBy'), choice('CommentType', ['Reply'], 'Reply'),
      yesNo('IsImportant'), yesNo('IsUrgent')
    ]
  },
  {
    name: LIST.notes, kind: 'list', hasVersions: true, systemIndexes: ['Created'],
    columns: [toTicket('TicketLookup'), TICKET_REF, richNote('CommentText'), yesNo('IsImportant'), yesNo('IsUrgent'), text('CopiedFrom')]
  },
  {
    name: LIST.notifications, kind: 'list', hasVersions: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      text('Recipient'), text('RecipientEmail', true), choice('HD_Role', ['Agent', 'Supervisor', 'Requester'], undefined, true),
      choice('NotificationType', NOTIFICATION_EVENTS), note('Message'), yesNo('IsRead'), date('CreatedDate', true), toTicket('TicketID'), TICKET_REF,
      text('KBArticleKey')
    ]
  },
  {
    name: LIST.audit, kind: 'list', hasVersions: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      choice('Action', AUDIT_ACTIONS), text('OldValue'), text('NewValue'), note('ActionDetails'), date('ActionDate', true), person('ActionBy'),
      toTicket('Ticket'), TICKET_REF, number('KBArticleId', true), text('KBArticleKey', true)
    ]
  },
  {
    // The flags of each e-mail about a ticket: sent or not, when, how often it was tried, and why it failed.
    name: LIST.emailLog, kind: 'list', hasVersions: false, isReadInSharePoint: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      TICKET_REF, text('EmailEvent'), text('RecipientEmail'), yesNo('EmailSent', false, true), date('EmailSentDate'), number('EmailAttempts'), note('EmailError')
    ]
  },
  {
    // Pictures of the screen are attachments. "Own items" is set before anybody receives access.
    name: LIST.errorLog, kind: 'list', hasVersions: false, isReadInSharePoint: true, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      text('ErrorCode', true), note('ErrorMessage'), text('AppPage'), text('Reference'), text('AppVersion'), text('Browser')
    ]
  },
  // No versions for the two lists below: old versions would keep questions that the app has deleted on purpose.
  {
    name: LIST.aiLog, kind: 'list', hasVersions: false, isOwnItemsOnly: true, systemIndexes: ['Created'],
    columns: [
      note('QueryText'), note('AISummary'), person('Requester'), date('QueryDate', true), yesNo('WasHelpful'), text('SessionId', true),
      choice('Outcome', AI_SESSION_OUTCOMES, 'open'), text('Reason'), text('RequestId'), text('TicketNumber'), date('EndedAt')
    ]
  },
  {
    name: LIST.userState, kind: 'list', hasVersions: false, isOwnItemsOnly: true, systemIndexes: ['Title'],
    columns: [number('UserRef', true), note('StateValue')]
  },
  { name: LIST.archive, kind: 'library', hasVersions: true, systemIndexes: [], columns: articleColumns },
  { name: LIST.knowledge, kind: 'library', hasVersions: true, hasApproval: true, isSearchable: true, systemIndexes: [], columns: articleColumns }
];
