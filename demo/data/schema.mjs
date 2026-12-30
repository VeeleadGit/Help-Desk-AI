/**
 * Lists and columns of the data model (design/05-data-model.md, sections 2 to 4) as data.
 * Used by the validator and by app/docs/SCHEMA.md. The product creates its lists from app/src/provisioning.
 *
 * Column text: name | type | evidence for the name | evidence for the type | further settings
 *   Evidence: C = Confirmed in the sample's code, I = Inferred from how the code uses it, N = new in this product.
 *   Settings: index, required, choices=A;B, list=<target list>, max=<characters>
 */
const TICKET_STATUS = 'New;Assigned;InProgress;Pending;Escalated;Resolved;Closed;Merged;Spam';
export const EVENTS = 'UnAssigned;Assigned;Reply;Attachment;Internal Note;In Progress;Pending Info;Resolved;Closed;Merged;Reopened;Escalated;SLA Warning;SLA Breached;Draft Created;Submitted for Approval;Resubmitted;Approved / Published;Rejected / Returned;Withdrawn;AI answer reported';
export const AUDIT_ACTIONS = 'Created;Assigned;Unassigned;StatusChanged;Escalated;Resolved;Reopened;Merged;LinkedNotify;UrgentComment;AttachmentUploaded;FieldChanged;Draft Created;Submitted for Approval;Approved / Published;Rejected / Returned;Edited;Version Restored;Withdrawn;Article Deleted;Config Added;Config Updated;Config Deleted;Config Enabled;Config Disabled;AI Connected;AI Disconnected;AI State Changed';

const ARTICLE_COLUMNS = [
  'ArticleTitle|text|C|I', 'Summary|note|C|I|max=500', 'ArticleStatus|choice|C|C|choices=Draft;In Review;Published;Withdrawn', 'KBCategory|lookup|C|C|list=HD_Categories|index',
  'KBSubCategory|lookup|C|C|list=HD_SubCategories', 'Tags|text|C|I', 'PublishDate|datetime|C|I', 'ApprovedBy|user|C|C', 'SourceTicketID|number|C|I', 'AttachmentUrl|text|C|I',
  'RejectionReason|note|C|I', 'ArticleKey|text|N|N|index',
];

const RAW = {
  HD_Tickets: { kind: 'list', evidence: 'wp:128351-128387, 129136-129144, 133034-133058, 133259, 137153', columns: [
    'Title|text|C|C|required', 'Description|richnote|C|I', 'Priority|choice|C|I|choices=Critical;High;Medium;Low|required', `Status|choice|C|I|choices=${TICKET_STATUS}|required|index`,
    'TicketType|choice|C|I|choices=Incident;Request;Problem;Change', 'RequesterEmail|text|C|I|index', 'Requester|user|C|C|required', 'AssignedAgent|user|C|C|index',
    'Department|lookup|C|C|list=HD_Categories|index', 'SubCategory|lookup|C|C|list=HD_SubCategories', 'CreatedDate|datetime|C|I|index|required', 'AssignedDate|datetime|C|I', 'InProgressDate|datetime|C|I',
    'ResolvedDate|datetime|C|I|index', 'ClosedDate|datetime|C|I|index', 'SLADueDate|datetime|C|I|index', 'FirstReplyDue|datetime|N|N', 'FirstReplyDate|datetime|N|N', 'IsEscalated|boolean|C|I', 'ReopenCount|number|C|I', 'ResolutionNotes|richnote|C|I',
    'SatisfactionComment|note|C|C', 'SourceChannel|choice|C|I|choices=Portal;Email;Phone;Assistant', 'AIResolutionShown|boolean|C|I', 'AIResolutionText|note|C|I', 'MergedIntoTicketID|number|C|I|index',
    'MergedTicketCount|number|C|I', 'TicketID0|text|C|I', 'ConvertToKB|choice|C|I|choices=Pending;Yes;No', 'PublicThread|note|N|N|max=60000', 'SatisfactionScore|number|N|N', 'PendingSince|datetime|N|N',
    'RaisedFor|user|N|N', 'RaisedForEmail|text|N|N', 'SourceTicketNumber|text|N|N|index',
  ] },
  HD_TicketLinks: { kind: 'list', evidence: 'new', columns: [
    'Title|text|N|N|required', 'PrimaryTicketId|number|N|N|index|required', 'LinkedTicketId|number|N|N|index', 'Kind|choice|N|N|choices=merge;raisedFor|required', 'ExpectedPerson|user|N|N',
    'LinkedAt|datetime|N|N', 'CopiedUntil|datetime|N|N', 'MirroredStatus|text|N|N', 'IsOpen|boolean|N|N|index',
  ] },
  HD_TicketComments: { kind: 'list', evidence: 'wp:128388-128402, 134022', columns: [
    'Title|text|C|C|required', 'TicketLookup|lookup|C|C|list=HD_Tickets|required', 'TicketRef|number|N|N|index', 'CommentText|richnote|C|I|required', 'CommentDate|datetime|C|I', 'CommentBy|user|C|C', 'CommentType|choice|C|I|choices=Reply',
    'IsImportant|boolean|C|I', 'IsUrgent|boolean|C|I',
  ] },
  HD_TicketNotes: { kind: 'list', evidence: 'new', columns: [
    'Title|text|N|N|required', 'TicketLookup|lookup|N|N|list=HD_Tickets|required', 'TicketRef|number|N|N|index', 'CommentText|richnote|N|N|required', 'IsImportant|boolean|N|N', 'IsUrgent|boolean|N|N', 'CopiedFrom|text|N|N',
  ] },
  HD_AuditLog: { kind: 'list', evidence: 'wp:128403-128414, 129200-129235, 129456', columns: [
    'Title|text|C|C|required', `Action|choice|C|I|choices=${AUDIT_ACTIONS}|required`, 'OldValue|text|C|I|max=255', 'NewValue|text|C|I|max=255', 'ActionDetails|note|C|I', 'ActionDate|datetime|C|I|index|required',
    'ActionBy|user|C|C', 'Ticket|lookup|I|C|list=HD_Tickets', 'TicketRef|number|N|N|index', 'KBArticleId|number|I|I|index', 'KBArticleKey|text|N|N|index',
  ] },
  HD_Notification: { kind: 'list', evidence: 'wp:138054-138086, 138270-138300', columns: [
    'Title|text|C|C|required|max=255', 'Recipient|text|C|I', 'RecipientEmail|text|C|I|index', 'HD_Role|choice|C|C|choices=Agent;Supervisor;Requester|index', `NotificationType|choice|C|C|choices=${EVENTS}`, 'Message|note|C|I',
    'IsRead|boolean|C|I', 'CreatedDate|datetime|C|I|index', 'TicketID|lookup|C|C|list=HD_Tickets', 'TicketRef|number|N|N|index', 'KBArticleKey|text|N|N',
  ] },
  HD_UserState: { kind: 'list', evidence: 'new', columns: ['Title|text|N|N|required|index', 'UserRef|number|N|N|index', 'StateValue|note|N|N|required'] },
  HD_Categories: { kind: 'list', evidence: 'wp:132488-132500, 135550-135556, 142496-142510', columns: [
    'Title|text|C|C|required', 'CategoryName|text|C|I|index|required', 'CategoryDescription|note|C|I', 'IconName|text|C|I', 'SortOrder|number|C|I', 'IsActive|boolean|C|I', 'DefaultAgent|user|C|C', 'Stage|number|C|I',
    'SubCategory|lookupmulti|I|C|list=HD_SubCategories',
  ] },
  HD_SubCategories: { kind: 'list', evidence: 'wp:132280-132307, 135665-135710, 135978', columns: [
    'Title|text|C|C|required', 'SubCategoryName|text|C|I|required', 'ParentCategory|lookup|I|C|list=HD_Categories|required', 'IsActive|boolean|C|I',
  ] },
  HD_Agents: { kind: 'list', evidence: 'wp:128416-128425, 132429, 144466, 144497', columns: [
    'Title|text|I|I|required', 'Agent|user|C|C|required', 'AvailabilityStatus|choice|C|I|choices=Available;Busy;Unavailable', 'Specializations|text|C|I', 'MaxOpenTickets|number|C|I', 'IsActive|boolean|C|I',
  ] },
  HD_KnowledgeDocuments: { kind: 'library', evidence: 'wp:128427-128453, 140376-140377, 145118', columns: ARTICLE_COLUMNS },
  HD_KnowledgeArchive: { kind: 'library', evidence: 'new', columns: ARTICLE_COLUMNS },
  HD_AIResolutionLog: { kind: 'list', evidence: 'wp:142030-142088, 142150-142190', columns: [
    'Title|text|C|C|required', 'QueryText|note|C|I', 'AISummary|note|C|I', 'Requester|user|C|C', 'QueryDate|datetime|C|C|index', 'WasHelpful|boolean|C|C', 'SessionId|text|N|N|index',
    'Outcome|choice|N|N|choices=open;solved;not_helpful;reported_harmful;ticket_created;not_found;blocked;limit;error', 'Reason|text|N|N', 'RequestId|text|N|N', 'TicketNumber|text|N|N', 'EndedAt|datetime|N|N',
  ] },
  HD_SystemConfig: { kind: 'list', evidence: 'wp:128325-128350, 129889-129925', columns: ['Title|text|C|C|required|index', 'ConfigValue|note|C|C|required'] },
  HD_AIConnection: { kind: 'list', evidence: 'new', columns: ['Title|text|N|N|required', 'ConfigValue|note|N|N|required'] },
  HD_AppSettings: { kind: 'list', evidence: 'new', columns: ['Title|text|N|N|required|index', 'SettingValue|note|N|N', 'SettingDescription|note|N|N'] },
  HD_EmailLog: { kind: 'list', evidence: 'new', columns: [
    'Title|text|N|N|required', 'TicketRef|number|N|N|index', 'EmailEvent|text|N|N', 'RecipientEmail|text|N|N', 'EmailSent|boolean|N|N|index', 'EmailSentDate|datetime|N|N', 'EmailAttempts|number|N|N', 'EmailError|note|N|N',
  ] },
  HD_ErrorLog: { kind: 'list', evidence: 'new', columns: [
    'Title|text|N|N|required', 'ErrorCode|text|N|N|index', 'ErrorMessage|note|N|N', 'AppPage|text|N|N', 'Reference|text|N|N', 'AppVersion|text|N|N', 'Browser|text|N|N',
  ] },
};

function parseColumn(text) {
  const [name, type, nameEvidence, typeEvidence, ...settings] = text.split('|');
  const value = (key) => settings.find((setting) => setting.startsWith(`${key}=`))?.slice(key.length + 1);
  return {
    name, type, nameEvidence, typeEvidence, isIndexed: settings.includes('index'), isRequired: settings.includes('required'),
    choices: value('choices')?.split(';'), list: value('list'), max: value('max') ? Number(value('max')) : undefined,
  };
}

export const SCHEMA = Object.fromEntries(Object.entries(RAW).map(([name, list]) => [name, { ...list, columns: list.columns.map(parseColumn) }]));

/** Field of a list row in the JSON files: people and lookups are stored by ID, as SharePoint returns them. */
export const storedName = (column) => (['user', 'lookup', 'lookupmulti'].includes(column.type) ? `${column.name}Id` : column.name);

/** Columns SharePoint keeps by itself. */
export const SYSTEM_FIELDS = ['Id', 'AuthorId', 'EditorId', 'Created', 'Modified', 'Attachments', 'AttachmentFiles', 'FileLeafRef', 'FileRef', 'Version', 'Versions', 'ReadableBy'];
export const SETTING_KEYS = ['sla_config', 'sla_days', 'escalation', 'notification_rules', 'auto_assignment', 'merge_settings', 'pending_user', 'aibot_settings', 'ai_pause', 'ai_text_cleanup', 'index_cleanup', 'branding', 'assistant_texts', 'schemaVersion'];
