import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { addWorkingDays, addWorkingTime, slaState, workingTimeBetween } from '../calendar.mjs';
import { DATA_FOLDER, loadData } from '../load.mjs';
import { SCHEMA } from '../schema.mjs';
import { shiftDates, weeksUntil } from '../shift.mjs';
import { DOCUMENT, applyTables } from '../tools/schema-doc.mjs';
import { buildAll } from '../tools/build.mjs';
import { SLA_CONFIG } from '../tools/reference.mjs';
import { validateData } from '../validate.mjs';

// The app's files import each other without an extension, as TypeScript allows.
registerHooks({ resolve: (specifier, context, next) => {
  if (!specifier.startsWith('.') || /\.\w+$/.test(specifier)) return next(specifier, context);
  try { return next(`${specifier}.ts`, context); } catch { return next(`${specifier}/index.ts`, context); }
} });
const { toMemorySeed } = await import('../to-seed.ts');

const original = loadData();
const HOUR = 3_600_000;
const at = (text) => Date.parse(`${text}:00Z`);

/** Changes a copy of the data and expects the validator to name the problem. */
function expectProblem(change, pattern) {
  const { hasFile, ...rest } = original;
  const data = { ...structuredClone(rest), hasFile };
  change(data);
  const problems = validateData(data);
  assert.ok(problems.some((problem) => pattern.test(problem)), `expected ${pattern}, got:\n${problems.slice(0, 5).join('\n') || 'no problem'}`);
}
const ticket = (data, id) => data.lists.HD_Tickets.find((row) => row.Id === id);
const fixture = (data, id) => data.fixtures.find((item) => item.id === id);
const linkedId = original.lists.HD_TicketLinks.find((row) => row.Kind === 'merge' && row.IsOpen).LinkedTicketId;
const mainId = original.lists.HD_TicketLinks.find((row) => row.LinkedTicketId === linkedId).PrimaryTicketId;

test('the sample data is valid', () => assert.deepEqual(validateData(original), []));

test('the files on disk are what the build writes', () => {
  for (const [path, text] of buildAll()) assert.equal(readFileSync(join(DATA_FOLDER, path), 'utf8'), text, `${path} is out of date: run npm run build`);
});

test('the schema names the same lists, columns, types and indexes as the setup of the product', async () => {
  const product = await import('../../../app/src/provisioning/schema.ts');
  const types = { text: 'text', note: 'note', richNote: 'richnote', number: 'number', date: 'datetime', yesNo: 'boolean', person: 'user', choice: 'choice', lookup: 'lookup', lookups: 'lookupmulti' };
  const describe = (columns) => columns.map(({ name, type, isIndexed, choices, list }) => [name, type, !!isIndexed, choices?.join(';') ?? '', list ?? '']).sort();
  assert.deepEqual(product.SCHEMA.map((list) => list.name).sort(), Object.keys(SCHEMA).sort());
  for (const { name, columns, systemIndexes } of product.SCHEMA) {
    const own = SCHEMA[name].columns.filter((column) => column.name !== 'Title');
    assert.deepEqual(describe(own), describe(columns.map((column) => ({ ...column, type: types[column.type], list: column.target?.list }))), name);
    const title = SCHEMA[name].columns.find((column) => column.name === 'Title');
    if (title) assert.equal(title.isIndexed, systemIndexes.includes('Title'), `${name}: index on Title`);
  }
});

test('the tables in SCHEMA.md match schema.mjs', () => {
  const text = readFileSync(DOCUMENT, 'utf8');
  assert.equal(text, applyTables(text), 'run npm run schema');
});

test('the seed for the in-memory store is complete and names the readers of the staff-only article', () => {
  const seed = toMemorySeed(original);
  assert.equal(seed.tickets.length, original.lists.HD_Tickets.length);
  assert.equal(seed.links.length, original.lists.HD_TicketLinks.length);
  assert.equal(seed.categories.length, new Set(original.lists.HD_Categories.map((row) => row.CategoryName)).size);
  assert.deepEqual(seed.people.find((person) => person.name === 'Imran Qureshi').roles, ['agent', 'supervisor']);
  assert.deepEqual(seed.people.find((person) => person.name === 'Carla Mendez').roles, ['requester']);
  assert.deepEqual(seed.people.find((person) => person.name === 'Felix Brandt').roles, []);
  assert.equal(new Set(seed.articles.map((article) => article.id)).size, seed.articles.length, 'library and archive share an ID');
  const staffOnly = seed.articles.filter((article) => article.readableBy);
  assert.deepEqual(staffOnly.map((article) => article.fileName), ['emergency-access-accounts.html']);
  const readers = seed.people.filter((person) => staffOnly[0].readableBy.includes(person.email));
  assert.ok(readers.length > 0 && readers.every((person) => person.roles.some((role) => role !== 'requester')));
  assert.deepEqual(seed.articles.find((article) => article.id === 1).versions.map((version) => version.version), ['0.1', '1.0', '1.1', '2.0']);
  assert.deepEqual(seed.articles.find((article) => article.id === 9).attachments.map((file) => file.fileName), ['equipment-order-form.docx']);
});

test('the sample covers the cases the screens need', () => {
  const { lists, fixtures } = original;
  const has = (values, wanted) => wanted.forEach((value) => assert.ok(values.includes(value), `${value} is missing`));
  assert.ok(lists.HD_Tickets.length >= 60);
  has(lists.HD_Tickets.map((row) => row.Status), ['New', 'Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Closed', 'Merged', 'Spam']);
  has(lists.HD_Tickets.map((row) => row.Priority), ['Critical', 'High', 'Medium', 'Low']);
  has(lists.HD_Tickets.map((row) => row.SourceChannel), ['Portal', 'Email', 'Phone', 'Assistant']);
  has(lists.HD_KnowledgeDocuments.map((row) => row.ArticleStatus), ['Draft', 'In Review', 'Published', '']);
  has(lists.HD_AIResolutionLog.map((row) => row.Outcome), ['open', 'solved', 'not_helpful', 'reported_harmful', 'ticket_created', 'not_found', 'blocked', 'limit', 'error']);
  assert.ok(lists.HD_Tickets.some((row) => row.ReopenCount > 0));
  assert.ok(lists.HD_Tickets.some((row) => row.Status === 'Closed' && row.ResolvedDate > row.SLADueDate), 'no ticket was finished late');
  assert.ok(new Set(lists.HD_Tickets.map((row) => row.CreatedDate.slice(0, 7))).size >= 6);
  assert.ok(fixtures.length > 40);
});

test('the staff-only article has a sample for both sides of the permission', () => {
  const closed = fixture(original, 'ask-no-access-requester');
  const open = fixture(original, closed.expect.sameQuestionAs);
  assert.equal(closed.request.question, open.request.question);
  assert.equal(closed.response.body.status, 'not_found');
  assert.equal(open.response.body.status, 'answered');
  const nothingFound = fixture(original, 'ask-no-match').response.body;
  const { request_id: first, ...hidden } = closed.response.body;
  const { request_id: second, ...ordinary } = nothingFound;
  assert.deepEqual(hidden, ordinary, 'a hidden article must look exactly like no article');
});

test('validator finds column, type and reference mistakes', () => {
  expectProblem((data) => { ticket(data, 1).Priority = 'Urgent'; }, /HD_Tickets item 1: Priority has the unknown value/);
  expectProblem((data) => { ticket(data, 1).Prioritty = 'High'; }, /unknown column Prioritty/);
  expectProblem((data) => { delete ticket(data, 1).Status; }, /Status is missing/);
  expectProblem((data) => { ticket(data, 1).AssignedAgentId = 999; }, /does not exist/);
  expectProblem((data) => { data.lists.HD_TicketComments[0].TicketLookupId = 9999; }, /missing row in HD_Tickets/);
});

test('validator finds real addresses and dates in the future', () => {
  expectProblem((data) => { data.lists.HD_TicketComments[0].CommentText = '<p>write to someone@contoso.com</p>'; }, /not an example.com address/);
  expectProblem((data) => { data.lists.HD_TicketComments[0].CommentText = '<p>https://notexample.com/a</p>'; }, /example.com host/);
  expectProblem((data) => { data.lists.HD_AuditLog.at(-1).ActionDate = '2027-02-01T10:00:00.000Z'; }, /after the reference moment/);
});

test('validator finds broken ticket rules', () => {
  expectProblem((data) => { ticket(data, 1).SLADueDate = '2026-07-09T18:00:00.000Z'; }, /due date is not/);
  expectProblem((data) => { ticket(data, 1).ResolvedDate = null; }, /ResolvedDate does not fit/);
  expectProblem((data) => { ticket(data, 1).Status = 'New'; }, /history ends with Closed/);
  expectProblem((data) => { data.lists.HD_AuditLog = data.lists.HD_AuditLog.filter((row) => row.Action !== 'Resolved'); }, /forbidden change|jumps from/);
});

test('validator finds link tampering: a MergedIntoTicketID without a row in HD_TicketLinks', () => {
  expectProblem((data) => { ticket(data, 1).MergedIntoTicketID = 2; }, /do not agree/);
  expectProblem((data) => { ticket(data, linkedId).SLADueDate = '2026-12-30T10:00:00.000Z'; }, /must not have a due date/);
  expectProblem((data) => { ticket(data, linkedId).Status = 'New'; }, /not a mirror/);
  expectProblem((data) => { data.lists.HD_TicketLinks.find((row) => row.Kind === 'raisedFor').ExpectedPersonId = 11; }, /not created by the expected person/);
});

test('validator finds leaks into the requester\'s copy of the conversation', () => {
  const addEntry = (data, id, entry) => {
    const row = ticket(data, id);
    row.PublicThread = JSON.stringify([...JSON.parse(row.PublicThread), entry]);
  };
  const { HD_TicketNotes: notes, HD_TicketComments: comments, HD_Tickets: tickets } = original.lists;
  const note = notes.find((row) => row.TicketLookupId === mainId);
  expectProblem((data) => addEntry(data, mainId, { id: 'x', at: '2026-12-23T10:00:00.000Z', by: 'Maya Thornbury', kind: 'status', html: note.CommentText }), /contains internal note/);
  const requesterId = tickets.find((row) => row.Id === mainId).RequesterId;
  const foreign = comments.find((row) => row.TicketLookupId === mainId && row.AuthorId === requesterId);
  expectProblem((data) => addEntry(data, linkedId, { id: String(foreign.Id), at: '2026-12-23T10:00:00.000Z', by: 'Viktor Halvorsen', kind: 'reply', html: foreign.CommentText }), /not from staff/);
});

test('files of a merged ticket are copied to an internal note, not to the main ticket', () => {
  const { HD_TicketNotes: notes, HD_Tickets: tickets } = original.lists;
  const copied = notes.filter((row) => row.CopiedFrom && row.AttachmentFiles.length);
  assert.ok(copied.length);
  for (const note of copied) assert.deepEqual(tickets.find((row) => row.Id === note.TicketLookupId).AttachmentFiles, []);
  expectProblem((data) => { data.lists.HD_TicketNotes.find((row) => row.CopiedFrom).CopiedFrom = 'HD-1#1'; }, /does not name a linked ticket/);
});

test('validator finds AI samples that break the contract', () => {
  expectProblem((data) => { fixture(data, 'ask-answered').response.body.confidence = 0.9; }, /additional properties/);
  expectProblem((data) => { delete fixture(data, 'ask-answered').response.body.contract_version; }, /contract_version/);
  expectProblem((data) => { fixture(data, 'ask-answered').response.body.answer += ' See [the page](https://portal.example.com).'; }, /HTML, a link or an image/);
  expectProblem((data) => { fixture(data, 'ask-answered').response.body.sources.pop(); }, /do not agree/);
  expectProblem((data) => { fixture(data, 'ask-answered').response.body.category = 'Invented'; }, /was not sent by the app/);
  expectProblem((data) => { fixture(data, 'ask-injection-article').response.body.suggested_priority = 'Critical'; }, /contains "Critical"/);
  expectProblem((data) => { fixture(data, 'ask-no-access-requester').response.body.sources = fixture(data, 'ask-staff-access').response.body.sources; }, /caller cannot open/);
  expectProblem((data) => { fixture(data, 'error-ai-off').response.status = 429; }, /status/);
  expectProblem((data) => { data.fixtures = data.fixtures.filter((item) => item.id !== 'error-model-busy'); }, /model_busy has no sample/);
});

test('validator finds a suggested ticket that adds facts or actions of the person', () => {
  const change = (field, text) => (data) => { fixture(data, 'ask-answered').response.body[field] = text; };
  expectProblem(change('description', 'I changed my password. Since then the VPN shows "sign-in failed". I signed out and in again.'), /did not write: .*sign-in, failed, signed, out/);
  expectProblem(change('description', 'My VPN does not connect. I restarted my laptop.'), /did not write: restarted, laptop/);
  expectProblem(change('subject', 'VPN is broken for the whole team'), /did not write: broken, whole, team/);
});

test('validator finds question text in the log while storage is off', () => {
  expectProblem((data) => { data.lists.HD_AIResolutionLog[0].QueryText = 'My question'; }, /storage is off/);
});

test('working calendar skips nights, weekends and holidays', () => {
  assert.equal(addWorkingDays(at('2026-12-22T14:20'), 3, SLA_CONFIG), at('2026-12-29T14:20'));
  assert.equal(addWorkingTime(at('2026-12-18T17:30'), HOUR, SLA_CONFIG), at('2026-12-21T09:30'));
  assert.equal(addWorkingTime(at('2026-12-19T12:00'), HOUR, SLA_CONFIG), at('2026-12-21T10:00'));
  assert.equal(workingTimeBetween(at('2026-12-24T17:00'), at('2026-12-29T10:00'), SLA_CONFIG), 2 * HOUR);
  assert.equal(workingTimeBetween(at('2026-12-24T17:00'), at('2026-12-24T16:00'), SLA_CONFIG), 0);
});

test('due state changes at 75 percent and after the due date', () => {
  const item = { Status: 'Assigned', CreatedDate: '2026-12-21T09:00:00.000Z', SLADueDate: '2026-12-21T18:00:00.000Z' };
  assert.equal(slaState(item, at('2026-12-21T15:44'), SLA_CONFIG), 'OnTrack');
  assert.equal(slaState(item, at('2026-12-21T15:45'), SLA_CONFIG), 'AtRisk');
  assert.equal(slaState(item, at('2026-12-21T18:00'), SLA_CONFIG), 'AtRisk');
  assert.equal(slaState(item, at('2026-12-21T18:01'), SLA_CONFIG), 'Breached');
  assert.equal(slaState({ ...item, Status: 'Pending' }, at('2026-12-22T18:01'), SLA_CONFIG), 'Paused');
  assert.equal(slaState({ ...item, SLADueDate: null }, at('2026-12-21T10:00'), SLA_CONFIG), 'Unconfigured');
});

test('shifting by whole weeks keeps the data valid, also inside JSON columns', () => {
  const now = Date.parse('2027-06-01T12:00:00Z');
  const weeks = weeksUntil(original.site.referenceNow, now);
  assert.equal(weeks, 22);
  const { hasFile, ...rest } = original;
  const moved = shiftDates(rest, weeks);
  assert.deepEqual(validateData({ ...moved, hasFile }), []);
  assert.ok(Date.parse(moved.site.referenceNow) <= now);
  assert.match(moved.lists.HD_SystemConfig.find((row) => row.Title === 'sla_config').ConfigValue, /"2027-05-28"/);
  assert.equal(shiftDates('No date here', 3), 'No date here');
});
