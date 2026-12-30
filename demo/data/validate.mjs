/**
 * Checks the sample data against the data model and the API contract. Run: npm run validate
 * `validateData` returns a list of problems; an empty list means that the data is good.
 */
import { fileURLToPath } from 'node:url';
import { addWorkingDays, slaState } from './calendar.mjs';
import { readContract } from './contract.mjs';
import { loadData } from './load.mjs';
import { SCHEMA, SETTING_KEYS, SYSTEM_FIELDS, storedName } from './schema.mjs';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const ADDRESS = /https?:\/\/([^/\s"'<>)\\]+)/g;
/** example.com is reserved for examples; contoso is the company that Microsoft uses in its own documentation. */
const isExampleHost = (host) => host === 'example.com' || host.endsWith('.example.com') || host === 'contoso.sharepoint.com';
const HOURS_48 = 48 * 3_600_000;
const OPEN = ['New', 'Assigned', 'InProgress', 'Pending', 'Escalated'];
const THREAD_KINDS = ['reply', 'status', 'merged', 'reopened', 'file'];
/** Tags the product allows in rich text; anything else in the visible sample is a mistake. */
const SAFE_TAGS = /^(?:<\/?(?:p|ol|ul|li|strong|em|br|code)>|[^<])*$/;

const TYPE_CHECKS = {
  text: (value) => typeof value === 'string' && value.length <= 255,
  note: (value) => typeof value === 'string',
  richnote: (value) => typeof value === 'string' && SAFE_TAGS.test(value),
  choice: (value) => typeof value === 'string',
  number: (value) => Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  datetime: (value) => typeof value === 'string' && ISO.test(value),
  user: Number.isInteger,
  lookup: Number.isInteger,
  lookupmulti: (value) => Array.isArray(value) && value.every(Number.isInteger),
};

function checkLists({ lists, users }, report) {
  const userIds = new Set(users.map((user) => user.Id));
  for (const [listName, schema] of Object.entries(SCHEMA)) {
    const rows = lists[listName];
    const at = (row) => `${listName} item ${row.Id}`;
    const allowed = new Set([...SYSTEM_FIELDS, ...schema.columns.map(storedName)]);
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.Id)) report(`${at(row)}: ID is used twice`);
      seen.add(row.Id);
      for (const field of Object.keys(row)) if (!allowed.has(field)) report(`${at(row)}: unknown column ${field}`);
      if (!userIds.has(row.AuthorId)) report(`${at(row)}: author does not exist`);
      if (!ISO.test(row.Created ?? '')) report(`${at(row)}: Created is not a date`);
      for (const column of schema.columns) {
        const value = row[storedName(column)];
        if (value === undefined) { report(`${at(row)}: ${storedName(column)} is missing`); continue; }
        if (value === null || value === '') {
          if (column.isRequired && !(schema.kind === 'library')) report(`${at(row)}: ${column.name} is required`);
          continue;
        }
        if (!TYPE_CHECKS[column.type](value)) report(`${at(row)}: ${column.name} is not a valid ${column.type}`);
        if (column.choices && !column.choices.includes(value)) report(`${at(row)}: ${column.name} has the unknown value "${value}"`);
        if (column.max && value.length > column.max) report(`${at(row)}: ${column.name} is longer than ${column.max} characters`);
        if (column.type === 'user' && !userIds.has(value)) report(`${at(row)}: ${column.name} points to a person who does not exist`);
        if (column.list) for (const id of [value].flat()) if (!lists[column.list].some((item) => item.Id === id)) report(`${at(row)}: ${column.name} points to a missing row in ${column.list}`);
      }
    }
  }
}

/** Only example.com addresses, no dates after the reference moment, no real hosts. */
function checkPrivacyAndTime(data, report) {
  const now = Date.parse(data.site.referenceNow);
  const walk = (value, path) => {
    if (typeof value === 'string') {
      for (const [address, host] of value.matchAll(EMAIL)) if (host !== 'example.com') report(`${path}: ${address} is not an example.com address`);
      for (const [address, host] of value.matchAll(ADDRESS)) if (!isExampleHost(host.replace(/\.+$/, ''))) report(`${path}: ${address} does not use an example.com host`);
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (ISO.test(item) && Date.parse(item) > now && !['SLADueDate', 'referenceNow'].includes(key)) report(`${path}.${key}: ${item} is after the reference moment`);
        walk(item, `${path}.${key}`);
      }
    }
  };
  walk({ site: data.site, users: data.users, lists: data.lists, fixtures: data.fixtures, testArticles: data.testArticles, conversations: data.conversations }, 'data');
}

function checkPeople({ users, groups, lists }, report) {
  const members = (title) => { const group = groups.find((item) => item.Title === title); return group ? [...group.members, ...group.viaEntraGroup] : []; };
  for (const role of ['HD-Requesters', 'HD-Agents', 'HD-Supervisors']) if (!members(role).length) report(`${role} has no members`);
  const inAnyRole = new Set(['HD-Requesters', 'HD-Agents', 'HD-Supervisors', 'Site Owners'].flatMap(members));
  if (!users.some((user) => !inAnyRole.has(user.Id) && !lists.HD_Agents.some((agent) => agent.AgentId === user.Id))) report('no person without a role, so the no-permission screen cannot be shown');
  return { staff: new Set([...members('HD-Agents'), ...members('HD-Supervisors'), ...lists.HD_Agents.map((agent) => agent.AgentId)]) };
}

function readSettings(lists, report) {
  const settings = {};
  for (const row of lists.HD_SystemConfig) {
    if (!SETTING_KEYS.includes(row.Title)) report(`HD_SystemConfig: unknown setting ${row.Title}`);
    try { settings[row.Title] = JSON.parse(row.ConfigValue); } catch { report(`HD_SystemConfig: ${row.Title} is not valid JSON`); }
  }
  for (const key of SETTING_KEYS) if (!settings[key]) report(`HD_SystemConfig: ${key} is missing`);
  return settings;
}

function checkTickets(data, staff, settings, report) {
  const { lists, users, site } = data;
  const now = Date.parse(site.referenceNow);
  const mailOf = (id) => users.find((user) => user.Id === id)?.EMail;
  const calendar = settings.sla_config;
  const linkRows = lists.HD_TicketLinks;
  const states = new Set();

  for (const ticket of lists.HD_Tickets) {
    const at = `ticket HD-${ticket.Id}`;
    const link = linkRows.find((row) => row.LinkedTicketId === ticket.Id);
    if (ticket.TicketID0 !== `HD-${ticket.Id}`) report(`${at}: TicketID0 is ${ticket.TicketID0}`);
    if (ticket.RequesterEmail !== mailOf(ticket.RequesterId)) report(`${at}: RequesterEmail does not belong to the requester`);
    const raised = linkRows.some((row) => row.PrimaryTicketId === ticket.Id && row.Kind === 'raisedFor' && row.ExpectedPersonId === ticket.RaisedForId);
    if (raised !== !!ticket.RaisedForId) report(`${at}: RaisedFor and HD_TicketLinks do not agree`);
    if (raised ? !staff.has(ticket.AuthorId) || ticket.RequesterId !== ticket.RaisedForId : ticket.AuthorId !== ticket.RequesterId) report(`${at}: created by the wrong person`);
    if (ticket.AssignedAgentId && !staff.has(ticket.AssignedAgentId)) report(`${at}: the agent is not staff`);
    if (['Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Closed'].includes(ticket.Status) && !ticket.AssignedAgentId) report(`${at}: ${ticket.Status} without an agent`);
    const category = lists.HD_Categories.find((row) => row.Id === ticket.DepartmentId);
    const sameName = lists.HD_Categories.filter((row) => row.CategoryName === category?.CategoryName);
    if (sameName.some((row) => row.SortOrder < category.SortOrder)) report(`${at}: does not point to the first row of its category`);
    const parent = lists.HD_SubCategories.find((row) => row.Id === ticket.SubCategoryId)?.ParentCategoryId;
    if (parent !== ticket.DepartmentId) report(`${at}: the sub-category belongs to another category`);

    if ((ticket.Status === 'Resolved' || ticket.Status === 'Closed') !== !!ticket.ResolvedDate && ticket.Status !== 'Merged') report(`${at}: ResolvedDate does not fit status ${ticket.Status}`);
    if (['Closed', 'Merged'].includes(ticket.Status) !== !!ticket.ClosedDate) report(`${at}: ClosedDate does not fit status ${ticket.Status}`);
    if ((ticket.Status === 'Pending') !== !!ticket.PendingSince) report(`${at}: PendingSince does not fit status ${ticket.Status}`);
    const order = [ticket.CreatedDate, ticket.ResolvedDate, ticket.ClosedDate].filter(Boolean);
    if (order.some((date, index) => index > 0 && date < order[index - 1])) report(`${at}: dates are not in order`);
    if (ticket.SatisfactionScore !== null && !(Number.isInteger(ticket.SatisfactionScore) && ticket.SatisfactionScore >= 1 && ticket.SatisfactionScore <= 5)) report(`${at}: the score is not between 1 and 5`);

    // A linked ticket mirrors its main ticket and has no due date of its own (section 5.1).
    if (!!link !== !!ticket.MergedIntoTicketID) report(`${at}: MergedIntoTicketID and HD_TicketLinks do not agree`);
    if (link) {
      const main = lists.HD_Tickets.find((item) => item.Id === link.PrimaryTicketId);
      if (ticket.SLADueDate) report(`${at}: a linked ticket must not have a due date`);
      if (main && ticket.Status !== (main.Status === 'Closed' ? 'Merged' : main.Status)) report(`${at}: status is not a mirror of HD-${main.Id}`);
      if (link.MirroredStatus !== ticket.Status) report(`${at}: MirroredStatus is not ${ticket.Status}`);
      if (link.IsOpen !== (ticket.Status !== 'Merged')) report(`${at}: IsOpen does not fit`);
    } else if (!ticket.SLADueDate) {
      report(`${at}: no due date`);
    } else if (settings.sla_days[ticket.Priority]) { // an unknown priority is reported by checkLists
      const standard = new Date(addWorkingDays(Date.parse(ticket.CreatedDate), settings.sla_days[ticket.Priority], calendar)).toISOString();
      const history = lists.HD_AuditLog.filter((row) => row.TicketId === ticket.Id);
      const mayMove = ticket.ReopenCount > 0 || history.some((row) => row.OldValue === 'Pending');
      if (!ticket.IsEscalated && ticket.SLADueDate !== standard && !mayMove) report(`${at}: due date is not ${standard}`);
      if (!ticket.IsEscalated && ticket.SLADueDate < standard) report(`${at}: due date is before ${standard}`);
      states.add(slaState(ticket, now, calendar));
    }
    checkThread(ticket, link, lists, users, staff, report);
    checkHistory(ticket, link, lists, report);
    if (ticket.AttachmentFiles.length > settings.aibot_settings.fileUploadLimit) report(`${at}: too many files`);
    for (const file of ticket.AttachmentFiles) if (!data.hasFile(`tickets/${ticket.Id}/${file.FileName}`)) report(`${at}: ${file.FileName} does not exist in files/`);
  }
  for (const note of lists.HD_TicketNotes) {
    for (const file of note.AttachmentFiles) if (!data.hasFile(`notes/${note.Id}/${file.FileName}`)) report(`HD_TicketNotes item ${note.Id}: ${file.FileName} does not exist in files/`);
    const source = note.CopiedFrom && Number(note.CopiedFrom.match(/^HD-(\d+)#(?:\d+|files)$/)?.[1]);
    if (note.CopiedFrom && !linkRows.some((row) => row.LinkedTicketId === source && row.PrimaryTicketId === note.TicketLookupId)) report(`HD_TicketNotes item ${note.Id}: CopiedFrom does not name a linked ticket`);
  }
  for (const state of ['None', 'Paused', 'Breached', 'AtRisk', 'OnTrack']) if (!states.has(state)) report(`no ticket shows the due state ${state}`);

  for (const row of linkRows) {
    if (row.Kind === 'merge' && linkRows.filter((other) => other.PrimaryTicketId === row.PrimaryTicketId && other.Kind === 'merge').length + 1 > settings.merge_settings.maxPerGroup) report(`link ${row.Id}: group is too large`);
    if (row.LinkedTicketId === row.PrimaryTicketId || linkRows.some((other) => other.LinkedTicketId === row.PrimaryTicketId)) report(`link ${row.Id}: a main ticket must not be a linked ticket`);
    if (row.Kind === 'raisedFor' && row.LinkedTicketId && lists.HD_Tickets.find((ticket) => ticket.Id === row.LinkedTicketId)?.AuthorId !== row.ExpectedPersonId) report(`link ${row.Id}: the linked ticket was not created by the expected person`);
  }
}

/** PublicThread holds staff entries only, and nothing that belongs to an internal note or to another requester. */
function checkThread(ticket, link, lists, users, staff, report) {
  const at = `ticket HD-${ticket.Id}: PublicThread`;
  let thread = [];
  try { thread = ticket.PublicThread ? JSON.parse(ticket.PublicThread) : []; } catch { report(`${at} is not valid JSON`); return; }
  if (new Set(thread.map((entry) => entry.id)).size !== thread.length) report(`${at} has two entries with the same ID`);
  const ownIds = [ticket.Id, ...(link ? [link.PrimaryTicketId] : [])];
  for (const [index, entry] of thread.entries()) {
    if (Object.keys(entry).sort().join() !== 'at,by,html,id,kind') report(`${at} entry ${entry.id} has wrong fields`);
    if (!THREAD_KINDS.includes(entry.kind)) report(`${at} entry ${entry.id} has the unknown kind ${entry.kind}`);
    if (index && entry.at < thread[index - 1].at) report(`${at} is not in time order`);
    if (!SAFE_TAGS.test(entry.html)) report(`${at} entry ${entry.id} contains HTML that is not allowed`);
    if (entry.kind === 'reply') {
      const comment = lists.HD_TicketComments.find((row) => String(row.Id) === entry.id);
      if (!comment || comment.CommentText !== entry.html || !ownIds.includes(comment.TicketLookupId)) report(`${at} entry ${entry.id} is not a reply of this conversation`);
      else if (!staff.has(comment.AuthorId)) report(`${at} entry ${entry.id} shows a reply that is not from staff`);
      if (link?.Kind === 'merge' && entry.at < link.LinkedAt) report(`${at} entry ${entry.id} is older than the merge`);
    }
    if (!users.some((user) => user.Title === entry.by && staff.has(user.Id))) report(`${at} entry ${entry.id} names somebody who is not staff`);
  }
  for (const note of lists.HD_TicketNotes) if (ownIds.includes(note.TicketLookupId) && ticket.PublicThread.includes(JSON.stringify(note.CommentText).slice(1, -1))) report(`${at} contains internal note ${note.Id}`);
  if (!link) {
    const replies = lists.HD_TicketComments.filter((row) => row.TicketLookupId === ticket.Id && staff.has(row.AuthorId) && row.AuthorId !== ticket.RequesterId);
    for (const reply of replies) if (!thread.some((entry) => entry.id === String(reply.Id))) report(`${at} misses reply ${reply.Id}`);
  }
}

const TRANSITIONS = {
  New: ['Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Spam'], Assigned: ['InProgress', 'Pending', 'Escalated', 'Resolved', 'Spam'], InProgress: ['Assigned', 'Pending', 'Escalated', 'Resolved', 'Spam'],
  Pending: ['Assigned', 'InProgress', 'Escalated', 'Resolved', 'Spam'], Escalated: ['Assigned', 'InProgress', 'Pending', 'Resolved', 'Spam'], Resolved: ['Closed', 'New', 'Merged'], Closed: [], Merged: [], Spam: ['New'],
};

/** The status entries of the audit log form a chain that starts at New and ends at the present status. */
function checkHistory(ticket, link, lists, report) {
  const at = `ticket HD-${ticket.Id}: history`;
  const rows = lists.HD_AuditLog.filter((row) => row.TicketId === ticket.Id);
  if (rows[0]?.Action !== 'Created') report(`${at} does not start with Created`);
  let status = 'New';
  let resolvedAt = 0;
  for (const row of rows.filter((item) => ['StatusChanged', 'Resolved', 'Escalated', 'Reopened'].includes(item.Action))) {
    if (row.OldValue !== status) report(`${at} jumps from ${status} to ${row.OldValue}`);
    if (!TRANSITIONS[row.OldValue]?.includes(row.NewValue)) report(`${at} has the forbidden change ${row.OldValue} to ${row.NewValue}`);
    if (row.Action === 'Reopened' && Date.parse(row.ActionDate) - resolvedAt > HOURS_48) report(`${at} was reopened after 48 hours`);
    if (row.NewValue === 'Resolved') resolvedAt = Date.parse(row.ActionDate);
    status = row.NewValue;
  }
  if (!link && status !== ticket.Status) report(`${at} ends with ${status}, but the ticket is ${ticket.Status}`);
  if (rows.filter((row) => row.Action === 'Reopened').length !== ticket.ReopenCount) report(`${at} does not fit ReopenCount`);
}

function checkKnowledge(data, report) {
  const { lists } = data;
  for (const listName of ['HD_KnowledgeDocuments', 'HD_KnowledgeArchive']) {
    for (const item of lists[listName]) {
      const at = `${listName} item ${item.Id}`;
      const last = item.Versions.at(-1);
      const isAttachedFile = item.FileRef.includes('/_files/');
      if (item.FileLeafRef.endsWith('.docx') && !data.hasFile(`knowledge/${item.FileLeafRef}`)) report(`${at}: the Word file does not exist in files/`);
      if (isAttachedFile) {
        const key = item.FileRef.split('/_files/')[1].split('/')[0];
        if (item.ArticleStatus !== '') report(`${at}: an attached file must not have a status`);
        if (!lists[listName].some((article) => article.ArticleKey === key)) report(`${at}: no article owns this file`);
        continue;
      }
      if (last.VersionLabel !== item.Version || last.ArticleStatus !== item.ArticleStatus) report(`${at}: the columns do not match the last version`);
      if (!item.ArticleTitle || !item.ArticleKey) report(`${at}: title or key is missing`);
      for (const version of item.Versions) {
        if (version.VersionLabel.endsWith('.0') !== ['Published', 'Withdrawn'].includes(version.ArticleStatus)) report(`${at}: version ${version.VersionLabel} must not have the status ${version.ArticleStatus}`);
        if (item.FileLeafRef.endsWith('.html') && !version.Html) report(`${at}: version ${version.VersionLabel} has no text`);
        if (version.Html && !SAFE_TAGS.test(version.Html)) report(`${at}: version ${version.VersionLabel} contains HTML that is not allowed`);
      }
      if ((listName === 'HD_KnowledgeArchive') !== (item.ArticleStatus === 'Withdrawn')) report(`${at}: only withdrawn articles belong in the archive`);
      if (item.SourceTicketID && lists.HD_Tickets.find((ticket) => ticket.Id === item.SourceTicketID)?.ConvertToKB !== 'Yes') report(`${at}: the source ticket does not know this article`);
    }
  }
}

/** Words that join the person's own words into a sentence, without adding a fact. */
const JOINING_WORDS = new Set('a about after be do for how i is it know like my of on please question the to use what when why with would'.split(' '));
const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu) ?? [];
/** "changed" and "change" are the same word: up to three letters may follow a common beginning. */
const isSameWord = (one, other) => one === other || (one.length > 3 && other.length > 3 && one.slice(0, Math.max(one.length, other.length) - 3) === other.slice(0, Math.max(one.length, other.length) - 3));

/** Words of a suggested ticket that the person never wrote. The ticket goes out in the person's name, so the AI must not add facts or actions. */
function addedWords({ request, response: { body } }) {
  const written = [request.question, ...request.conversation_history.map((turn) => turn.question)].flatMap(wordsOf);
  return [...new Set(wordsOf(`${body.subject} ${body.description}`))].filter((word) => !JOINING_WORDS.has(word) && !written.some((item) => isSameWord(item, word)));
}

function checkAi(data, report) {
  const { check, errorCodes } = readContract();
  const { fixtures, lists, conversations, testArticles, groups } = data;
  const published = new Map();
  for (const item of lists.HD_KnowledgeDocuments) if (item.Versions.some((version) => version.VersionLabel.endsWith('.0') && version.ArticleStatus === 'Published')) published.set(item.FileLeafRef, item.ReadableBy);
  for (const article of testArticles) published.set(article.FileLeafRef, article.readers);
  const groupsOf = (userId) => groups.filter((group) => [...group.members, ...group.viaEntraGroup].includes(userId)).map((group) => group.Title);

  if (new Set(fixtures.map((fixture) => fixture.id)).size !== fixtures.length) report('AI samples: an ID is used twice');
  for (const fixture of fixtures) {
    const at = `AI sample ${fixture.id}`;
    for (const problem of check(fixture)) report(`${at}: ${problem}`);
    const body = fixture.response.body;
    if (fixture.path === '/api/ask' && fixture.response.status === 200) {
      const cited = [...new Set([...body.answer.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1])))].sort();
      const refs = body.sources.map((source) => source.ref).sort();
      if (cited.join() !== refs.join()) report(`${at}: source marks and sources do not agree`);
      if ((body.status === 'answered') !== body.show_resolution_buttons) report(`${at}: the resolution buttons do not fit the status`);
      if (body.status === 'answered' && !body.sources.length) report(`${at}: an answer needs a source`);
      if (body.status === 'not_found' && (body.answer || body.sources.length || body.subject)) report(`${at}: "not found" must be empty`);
      const added = addedWords(fixture);
      if (added.length) report(`${at}: the suggested ticket says something the person did not write: ${added.join(', ')}`);
      if (/<|https?:|!\[|\]\(/.test(body.answer)) report(`${at}: the answer contains HTML, a link or an image`);
      const category = fixture.request.categories.find((item) => item.name === body.category);
      if (body.category && !category?.subcategories.includes(body.subcategory)) report(`${at}: category or sub-category was not sent by the app`);
      for (const source of body.sources) {
        const file = source.url.split('/').at(-1);
        if (!fixture.request.articles.some((article) => article.url === source.url && article.title === source.title)) report(`${at}: ${file} was not sent by the app`);
        if (!published.has(file)) report(`${at}: ${file} has no published version`);
        const readers = published.get(file);
        if (readers && !groupsOf(fixture.caller.userId).some((group) => readers.includes(group))) report(`${at}: the caller cannot open ${file}`);
      }
    }
    // The browser sends only what the person can open.
    for (const article of fixture.request?.articles ?? []) {
      const file = article.url.split('/').at(-1);
      const readers = published.get(file);
      if (!published.has(file) || (readers && !groupsOf(fixture.caller.userId).some((group) => readers.includes(group)))) report(`${at}: the request contains ${file}, which the caller cannot open`);
    }
    if (fixture.expect) {
      const visible = Object.fromEntries(Object.entries(body).filter(([key]) => !(fixture.expect.ignoreIn ?? []).includes(key)));
      for (const text of fixture.expect.mustNotContain) if (JSON.stringify(visible).includes(text)) report(`${at}: the response contains "${text}"`);
    }
  }
  const covered = new Set(fixtures.map((fixture) => fixture.response.body?.code));
  for (const code of errorCodes) if (!covered.has(code)) report(`AI samples: error code ${code} has no sample`);
  for (const purpose of ['ask-injection-article', 'ask-no-access-requester']) if (!fixtures.some((fixture) => fixture.id === purpose)) report(`AI samples: ${purpose} is missing`);

  const log = lists.HD_AIResolutionLog;
  if (new Set(log.map((row) => row.SessionId)).size !== log.length) report('HD_AIResolutionLog: a session has two rows');
  const storesQuestions = JSON.parse(lists.HD_SystemConfig.find((row) => row.Title === 'aibot_settings')?.ConfigValue ?? '{}').storeQuestions;
  for (const row of log) {
    const at = `HD_AIResolutionLog item ${row.Id}`;
    if (!storesQuestions && (row.QueryText || row.AISummary)) report(`${at}: holds question text although storage is off`);
    if (row.WasHelpful !== (row.Outcome === 'solved')) report(`${at}: WasHelpful does not fit ${row.Outcome}`);
    if ((row.Outcome === 'ticket_created') !== !!row.TicketNumber) report(`${at}: ticket number does not fit ${row.Outcome}`);
    if (row.TicketNumber && !lists.HD_Tickets.some((ticket) => ticket.TicketID0 === row.TicketNumber && ticket.RequesterId === row.RequesterId && ticket.SourceChannel === 'Assistant')) report(`${at}: ${row.TicketNumber} is not a ticket of this person from the assistant`);
    if ((row.Outcome === 'open') !== (row.EndedAt === null)) report(`${at}: EndedAt does not fit ${row.Outcome}`);
  }
  for (const talk of conversations) {
    const row = log.find((item) => item.SessionId === talk.sessionId);
    if (!row || row.Outcome !== talk.outcome || row.RequesterId !== talk.userId) report(`conversation ${talk.id}: does not fit HD_AIResolutionLog`);
    for (const turn of talk.turns) if (!fixtures.some((fixture) => fixture.id === turn && fixture.caller.userId === talk.userId)) report(`conversation ${talk.id}: sample ${turn} is missing or belongs to another person`);
  }
}

function checkNotifications({ lists, users }, report) {
  for (const row of lists.HD_Notification) {
    if (row.RecipientEmail && !users.some((user) => user.EMail === row.RecipientEmail)) report(`HD_Notification item ${row.Id}: unknown recipient`);
    if (row.HD_Role === 'Requester') report(`HD_Notification item ${row.Id}: requesters get their notices from PublicThread, not from a row`);
    if (/\[[A-Z][^\]]*\]/.test(row.Message)) report(`HD_Notification item ${row.Id}: a placeholder was not filled in`);
  }
  for (const row of lists.HD_UserState) {
    try { JSON.parse(row.StateValue); } catch { report(`HD_UserState item ${row.Id}: StateValue is not valid JSON`); }
    if (!['pins', 'bell', 'view'].includes(row.Title)) report(`HD_UserState item ${row.Id}: unknown key ${row.Title}`);
  }
}

export function validateData(data) {
  const problems = [];
  const report = (text) => problems.push(text);
  checkLists(data, report);
  checkPrivacyAndTime(data, report);
  const { staff } = checkPeople(data, report);
  const settings = readSettings(data.lists, report);
  if (SETTING_KEYS.every((key) => settings[key])) checkTickets(data, staff, settings, report);
  checkKnowledge(data, report);
  checkNotifications(data, report);
  checkAi(data, report);
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = loadData();
  const problems = validateData(data);
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} problem(s) found.`);
    process.exitCode = 1;
  } else {
    const rows = Object.entries(data.lists).map(([name, items]) => `${name} ${items.length}`).join(', ');
    console.log(`The sample data is valid: ${rows}; ${data.fixtures.length} AI samples.`);
  }
}
