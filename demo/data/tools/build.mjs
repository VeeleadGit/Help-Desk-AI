/** Builds every generated file of the sample data. The result is the same on every run. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTS, CATEGORY_ROWS, ESCALATION, GROUPS, NOTIFICATION_RULES, SITE, SLA_CONFIG, SLA_DAYS, SUB_CATEGORIES, USERS } from './reference.mjs';
import { ARCHIVED, ARTICLES, ATTACHED_FORM } from './knowledge.mjs';
import { CONVERSATIONS, FIXTURES, TEST_ARTICLES, uuid } from './ai.mjs';
import { iso, parse, simulateTickets } from './simulate.mjs';

const SETUP_AT = '2026-05-04T08:00:00.000Z';
const AI_FROM = '2026-10-28T08:00:00.000Z';
const setupRow = { AuthorId: 51, EditorId: 51, Created: SETUP_AT, Modified: SETUP_AT };
const withIds = (rows) => rows.map((row, index) => ({ Id: index + 1, ...row }));
const byDate = (field) => (a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0);

function referenceLists() {
  const subIdsOf = (name) => {
    const rows = CATEGORY_ROWS.filter((row) => row[1] === name).map((row) => row[0]);
    return SUB_CATEGORIES.filter((sub) => rows.includes(sub[2])).map((sub) => sub[0]);
  };
  return {
    HD_Categories: CATEGORY_ROWS.map(([Id, CategoryName, CategoryDescription, IconName, SortOrder, IsActive, DefaultAgentId, Stage, subs]) => ({
      Id, Title: CategoryName, CategoryName, CategoryDescription, IconName, SortOrder, IsActive, DefaultAgentId, Stage, SubCategoryId: subs ?? subIdsOf(CategoryName), ...setupRow })),
    HD_SubCategories: SUB_CATEGORIES.map(([Id, SubCategoryName, ParentCategoryId, IsActive]) => ({ Id, Title: SubCategoryName, SubCategoryName, ParentCategoryId, IsActive, ...setupRow })),
    HD_Agents: AGENTS.map(([Id, AgentId, AvailabilityStatus, Specializations, MaxOpenTickets, IsActive]) => ({
      Id, Title: USERS.find((user) => user.Id === AgentId).Title, AgentId, AvailabilityStatus, Specializations, MaxOpenTickets, IsActive, ...setupRow })),
  };
}

function settingsList() {
  const rules = Object.fromEntries(NOTIFICATION_RULES.map(([event, active, message]) => [event, { active, message }]));
  const values = {
    sla_config: SLA_CONFIG,
    sla_days: SLA_DAYS,
    escalation: ESCALATION,
    notification_rules: { rules },
    auto_assignment: { enabled: true, maxTicketsPerAgent: 15, fallback: 'Unassigned', fallbackSupervisors: [] },
    merge_settings: { enabled: true, maxPerGroup: 10 },
    pending_user: { enabled: true, autoCloseHours: 120, reminder1Hours: 24, reminder2Hours: 72 },
    aibot_settings: { fileUploadLimit: 5, storeQuestions: false, storeQuestionsDays: 30 },
    ai_pause: { paused: false },
    index_cleanup: { itemIds: [] },
    ai_text_cleanup: { removed: 0 },
    branding: { productTitle: '', logoUrl: '', assistantName: '' },
    assistant_texts: { loading: ['Looking through the articles you can open', 'Writing a short answer'] },
    schemaVersion: { version: 1, lastRunAt: SETUP_AT, by: 'Nadia Kowalczyk' },
  };
  return withIds(Object.entries(values).map(([Title, value]) => ({ Title, ConfigValue: JSON.stringify(value), ...setupRow })));
}

/** Position of the version from which the present text applies. */
const lastMajor = (article) => article.versions.findLastIndex((version) => version.label.endsWith('.0'));

const articleKey = (article) => `10000000-0000-4000-8000-${(ARCHIVED.includes(article) ? 'a' : '').padEnd(4, '0')}${String(article.id).padStart(8, '0')}`;

function knowledgeList(articles, listName) {
  const categoryId = (path) => (path ? CATEGORY_ROWS.find((row) => row[1] === path.split('/')[0])[0] : null);
  const subCategoryId = (path) => (path ? SUB_CATEGORIES.find((row) => row[1] === path.split('/')[1])[0] : null);
  const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return articles.map((article) => {
    const last = article.versions.at(-1);
    const published = article.versions.filter((version) => version.status === 'Published').at(-1);
    const html = article.html ?? null;
    const text = html ? plain(html) : article.paragraphs.join(' ');
    return {
      Id: article.id, FileLeafRef: article.file, FileRef: `/sites/it-helpdesk/${listName}/${article.file}`,
      ArticleTitle: article.title, Summary: text.slice(0, 500), ArticleStatus: last.status, KBCategoryId: categoryId(article.category), KBSubCategoryId: subCategoryId(article.category),
      Tags: article.tags, PublishDate: published ? `${published.at}:00.000Z` : null, ApprovedById: published ? article.approver : null,
      SourceTicketID: article.source ? article.ticketId : null, AttachmentUrl: '', RejectionReason: article.rejection ?? '', ArticleKey: articleKey(article),
      AuthorId: article.author, EditorId: last.by, Created: `${article.versions[0].at}:00.000Z`, Modified: `${last.at}:00.000Z`,
      Version: last.label,
      Versions: article.versions.map((version, index) => ({
        VersionLabel: version.label, ArticleStatus: version.status, EditorId: version.by, Created: `${version.at}:00.000Z`, CheckInComment: version.note,
        Html: version === last && article.draftHtml ? article.draftHtml : article.oldHtml && index < lastMajor(article) ? article.oldHtml : html })),
      /** Item with its own permissions: only these groups can open it. Null = inherits from the library. */
      ReadableBy: article.staffOnly ? ['HD-Agents', 'HD-Supervisors'] : null,
    };
  });
}

/** A Word file attached to the article "Order equipment". It has no status and must never be listed as an article. */
function attachedForm() {
  const article = ARTICLES.find((item) => item.id === 9);
  const at = `${article.versions[0].at}:00.000Z`;
  return {
    Id: 17, FileLeafRef: ATTACHED_FORM.file, FileRef: `/sites/it-helpdesk/HD_KnowledgeDocuments/_files/${articleKey(article)}/${ATTACHED_FORM.file}`,
    ArticleTitle: '', Summary: '', ArticleStatus: '', KBCategoryId: null, KBSubCategoryId: null, Tags: '', PublishDate: null, ApprovedById: null, SourceTicketID: null, AttachmentUrl: '',
    RejectionReason: '', ArticleKey: '', AuthorId: article.author, EditorId: article.approver, Created: at, Modified: at, Version: '1.0',
    Versions: [{ VersionLabel: '1.0', ArticleStatus: '', EditorId: article.approver, Created: at, CheckInComment: '', Html: null }], ReadableBy: null,
  };
}

function articleAudit() {
  const rows = [];
  const add = (Action, article, version, by, OldValue = '') => rows.push({
    Title: `${Action}: ${article.title}`, Action, OldValue, NewValue: version.status, ActionDetails: version.note || `Version ${version.label}`, ActionDate: `${version.at}:00.000Z`,
    ActionById: by, TicketId: null, KBArticleId: article.id, KBArticleKey: articleKey(article), AuthorId: by, Created: `${version.at}:00.000Z` });
  for (const article of [...ARTICLES, ...ARCHIVED]) {
    let previous = '';
    article.versions.forEach((version) => {
      const action = version.status === 'Published' ? 'Approved / Published'
        : version.status === 'Withdrawn' ? 'Withdrawn'
          : version.status === 'In Review' ? 'Submitted for Approval'
            : previous === 'In Review' ? 'Rejected / Returned' : previous === 'Published' ? 'Edited' : 'Draft Created';
      add(action, article, version, version.by, previous);
      previous = version.status;
    });
  }
  return rows;
}

function configurationAudit() {
  const row = (at, by, Action, title, OldValue, NewValue) => ({ Title: `${Action}: ${title}`, Action, OldValue, NewValue, ActionDetails: title, ActionDate: `${at}:00.000Z`, ActionById: by, TicketId: null, KBArticleId: null, KBArticleKey: '', AuthorId: by, Created: `${at}:00.000Z` });
  return [
    row('2026-05-04T08:20', 51, 'Config Added', 'Standard settings', '', 'Created by Setup'),
    row('2026-08-24T15:10', 41, 'Config Updated', 'sla_config: holidays', '["2026-12-25","2026-12-28"]', '["2026-08-31","2026-12-25","2026-12-28"]'),
    row('2026-09-30T16:00', 41, 'Config Disabled', 'Agent Peter Gallant', 'Active', 'Inactive'),
    row('2026-10-26T14:05', 51, 'AI Connected', 'Azure backend', '', 'Connected'),
    row('2026-10-28T08:00', 41, 'AI State Changed', 'Assistant', 'admins', 'everyone'),
    row('2026-12-07T10:30', 41, 'Config Updated', 'sla_config: holidays', '["2026-08-31","2026-12-25","2026-12-28"]', '["2026-08-31","2026-12-25","2026-12-28","2027-01-01"]'),
    row('2026-12-18T16:30', 42, 'Config Updated', 'Agent Yuki Tanabe', 'Available', 'Unavailable'),
    row('2026-12-23T09:00', 42, 'Config Updated', 'Agent Rafael Costa', 'Available', 'Busy'),
  ];
}

/** Sessions of the assistant: the written conversations plus a steady flow of short ones. */
function aiSessions(tickets) {
  const ticketNumber = (title) => tickets.find((ticket) => ticket.Title === title).TicketID0;
  const row = (session, userId, at, minutes, Outcome, extra = {}) => ({
    Title: `AI session ${iso(at).slice(0, 10)}`, QueryText: '', AISummary: '', RequesterId: userId, QueryDate: iso(at), WasHelpful: Outcome === 'solved', SessionId: uuid(session), Outcome,
    Reason: '', RequestId: uuid(500_000 + session), TicketNumber: '', EndedAt: Outcome === 'open' ? null : iso(at + minutes * 60_000), AuthorId: userId, Created: iso(at), ...extra });

  const rows = CONVERSATIONS.map((talk) => row(talk.session, talk.userId, parse(talk.at), 4, talk.outcome, {
    RequestId: FIXTURES.find((item) => item.id === talk.turns.at(-1)).response.body.request_id, Reason: talk.reason ?? '', TicketNumber: talk.ticket ? ticketNumber(talk.ticket) : '' }));
  rows.push(row(14, 12, parse('2026-11-02T08:15'), 5, 'ticket_created', { TicketNumber: ticketNumber('VPN does not connect after the password change') }));

  rows.push(row(15, 13, parse('2026-12-21T08:49'), 6, 'ticket_created', { TicketNumber: ticketNumber('Shared mailbox for job applications') }));

  const outcomes = ['solved', 'solved', 'not_found', 'solved', 'not_helpful', 'solved', 'open', 'solved', 'solved', 'error', 'not_found', 'solved', 'not_helpful'];
  const people = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
  let day = Date.parse(AI_FROM);
  for (let index = 0; index < 32; index += 1) {
    const at = day + (90 + ((index * 97) % 420)) * 60_000;
    rows.push(row(100 + index, people[(index * 5) % people.length], at, 2 + (index % 5), outcomes[index % outcomes.length], outcomes[index % outcomes.length] === 'not_helpful' ? { Reason: index % 2 ? 'Too general' : 'Steps do not fit' } : {}));
    do day += 86_400_000; while ([0, 6].includes(new Date(day).getUTCDay()) || (index % 4 === 0 && new Date(day).getUTCDay() === 3));
  }
  return withIds(rows.sort(byDate('QueryDate')));
}

function articleNotifications() {
  const row = (at, by, event, message, recipient, KBArticleKey = '') => ({ Title: message, Recipient: recipient ? USERS.find((user) => user.Id === recipient).Title : 'HD-Supervisors', RecipientEmail: recipient ? USERS.find((user) => user.Id === recipient).EMail : '',
    HD_Role: recipient ? 'Agent' : 'Supervisor', NotificationType: event, Message: message, IsRead: false, CreatedDate: `${at}:00.000Z`, TicketIDId: null, KBArticleKey, AuthorId: by, Created: `${at}:00.000Z` });
  return [
    row('2026-12-22T11:20', 31, 'Submitted for Approval', 'Article Use the camera in the meeting rooms by Maya Thornbury waits for approval.', undefined, articleKey(ARTICLES.find((article) => article.title === 'Use the camera in the meeting rooms'))),
    row('2026-12-22T09:45', 19, 'AI answer reported', 'A user reported an AI answer. Please review it.'),
  ];
}

export function buildAll() {
  const { tickets, comments, notes, links, audit, notifications, files } = simulateTickets();
  for (const article of ARTICLES) if (article.source) article.ticketId = tickets.find((ticket) => ticket.Title === article.source).Id;
  for (const ticket of tickets) {
    if (ARTICLES.some((article) => article.ticketId === ticket.Id)) ticket.ConvertToKB = 'Yes';
    else if (ticket.Status === 'Closed' && ticket.TicketType === 'Request') ticket.ConvertToKB = 'No';
  }
  const idOf = (title) => tickets.find((ticket) => ticket.Title === title).Id;
  const state = (AuthorId, Title, value) => ({ Title, StateValue: JSON.stringify(value), AuthorId, Created: '2026-12-22T08:00:00.000Z', Modified: '2026-12-23T08:30:00.000Z' });
  const lists = {
    ...referenceLists(),
    HD_SystemConfig: settingsList(),
    HD_Tickets: tickets,
    HD_TicketComments: comments,
    HD_TicketNotes: notes,
    HD_TicketLinks: links,
    HD_AuditLog: withIds([...audit, ...articleAudit(), ...configurationAudit()].sort(byDate('ActionDate'))),
    HD_Notification: withIds([...notifications, ...articleNotifications()].sort(byDate('CreatedDate'))),
    HD_UserState: withIds([
      state(33, 'pins', { agent: [idOf('Year-end workbook takes ten minutes to open')] }),
      state(41, 'pins', { supervisor: [idOf('Several engineering laptops crash with the new graphics driver'), idOf('Slow VPN in the evening shift')] }),
      state(18, 'pins', { requester: [idOf('Write access for the supplier price list')] }),
      state(41, 'bell', { lastReadAt: { supervisor: '2026-12-22T17:30:00.000Z' }, readIds: [] }),
      state(13, 'bell', { lastReadAt: { requester: '2026-12-21T17:00:00.000Z' }, readIds: [] }),
      state(42, 'view', { lastRole: 'supervisor' }),
    ]),
    HD_KnowledgeDocuments: [...knowledgeList(ARTICLES, 'HD_KnowledgeDocuments'), attachedForm()],
    HD_KnowledgeArchive: knowledgeList(ARCHIVED, 'HD_KnowledgeArchive'),
    HD_AIResolutionLog: aiSessions(tickets),
  };
  // SharePoint cannot use an index on a lookup or person column below its limit of 5,000 rows, so these lists keep the number as well.
  const addNumber = (list, name, source, defaults = {}) => { lists[list] = lists[list].map((row) => ({ ...row, [name]: row[source], ...Object.fromEntries(Object.entries(defaults).filter(([key]) => !(key in row))) })); };
  addNumber('HD_TicketComments', 'TicketRef', 'TicketLookupId');
  addNumber('HD_TicketNotes', 'TicketRef', 'TicketLookupId');
  addNumber('HD_AuditLog', 'TicketRef', 'TicketId');
  addNumber('HD_Notification', 'TicketRef', 'TicketIDId', { KBArticleKey: '' });
  addNumber('HD_UserState', 'UserRef', 'AuthorId');
  const outputs = new Map();
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  outputs.set('site.json', json(SITE));
  outputs.set('users.json', json(USERS));
  outputs.set('groups.json', json(GROUPS));
  for (const [name, rows] of Object.entries(lists)) outputs.set(`lists/${name}.json`, json(rows));
  outputs.set('ai/fixtures.json', json(FIXTURES));
  outputs.set('ai/test-articles.json', json(TEST_ARTICLES));
  outputs.set('ai/conversations.json', json(CONVERSATIONS.map(({ session, at, ticket, ...talk }) => ({ ...talk, sessionId: uuid(session), startedAt: iso(parse(at)), ticketNumber: ticket ? tickets.find((item) => item.Title === ticket).TicketID0 : '' }))));
  for (const file of files) outputs.set(`files/${file.path}`, file.text);
  return outputs;
}

/** Word articles as { file name: paragraphs }, for tools/make-docx.py. */
export const WORD_ARTICLES = Object.fromEntries([...ARTICLES.filter((article) => article.paragraphs), ATTACHED_FORM].map((item) => [item.file, [item.title, ...item.paragraphs]]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--word-articles') {
    process.stdout.write(JSON.stringify(WORD_ARTICLES));
  } else {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    rmSync(join(root, 'lists'), { recursive: true, force: true });
    for (const folder of ['tickets', 'notes']) rmSync(join(root, 'files', folder), { recursive: true, force: true });
    const outputs = buildAll();
    for (const [path, text] of outputs) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    console.log(`Wrote ${outputs.size} files.`);
  }
}
