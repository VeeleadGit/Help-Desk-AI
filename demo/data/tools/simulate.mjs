/**
 * Plays the ticket stories in time order, by the rules of design/05-data-model.md, and returns list rows
 * with SharePoint column names (people and lookups as `<Column>Id`).
 */
import { addWorkingDays, addWorkingTime, workingDayLength, workingTimeBetween, slaState } from '../calendar.mjs';
import { CATEGORY_ROWS, ESCALATION, NOTIFICATION_RULES, SITE, SLA_CONFIG, SLA_DAYS, NOT_AVAILABLE_FROM, SUB_CATEGORIES, USERS } from './reference.mjs';
import { FILE_TEXT } from './files.mjs';
import { TICKETS } from './tickets.mjs';

const HOUR = 3_600_000;
const NOTIFICATIONS_FROM = '2026-12-14T00:00:00.000Z';

export const iso = (ms) => new Date(ms).toISOString();
export const parse = (text) => Date.parse(/Z$/.test(text) ? text : `${text}:00.000Z`);
const nameOf = (id) => USERS.find((user) => user.Id === id).Title;
const mailOf = (id) => USERS.find((user) => user.Id === id).EMail;
const number = (id) => `HD-${id}`;
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = (text) => `<p>${escapeHtml(text)}</p>`;

function messageFor(event, values) {
  const text = NOTIFICATION_RULES.find(([name]) => name === event)[2];
  return Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`[${key}]`, value), text);
}

/** Rotation: the ticket number picks among the available agents of the rows that name the sub-category. */
export function automaticAgent(ticketId, categoryName, subCategoryId, at) {
  const isAway = (agent) => NOT_AVAILABLE_FROM[agent] && at >= Date.parse(NOT_AVAILABLE_FROM[agent]);
  const candidates = CATEGORY_ROWS
    .filter(([, name, , , , active, agent, , subs]) => name === categoryName && active && agent && !isAway(agent) && (!subs || subs.includes(subCategoryId)))
    .sort((a, b) => a[7] - b[7] || a[0] - b[0])
    .map((row) => row[6]);
  return candidates.length ? candidates[ticketId % candidates.length] : null;
}

/** Turns relative working hours into moments. */
function timeline(story, id) {
  let cursor = parse(story.created);
  const entries = [{ at: cursor, id, action: 'create', args: [] }];
  for (const [action, offset, ...args] of story.events) {
    cursor = typeof offset === 'string' ? parse(offset) : addWorkingTime(cursor, offset * HOUR, SLA_CONFIG);
    entries.push({ at: Math.round(cursor / 60_000) * 60_000, id, action, args });
  }
  return entries;
}

export function simulateTickets() {
  const comments = [];
  const notes = [];
  const audit = [];
  const notifications = [];
  const links = [];
  const files = [];
  const threads = new Map();
  const tickets = new Map();
  const idByKey = new Map(TICKETS.map((story, index) => [story.options.key, index + 1]));

  const touch = (ticketId, at, by) => Object.assign(tickets.get(ticketId), { Modified: iso(at), EditorId: by });

  const addAudit = (ticketId, at, by, Action, OldValue, NewValue, ActionDetails) => {
    touch(ticketId, at, by);
    audit.push({ Title: `${Action}: ${number(ticketId)}`, Action, OldValue, NewValue, ActionDetails, ActionDate: iso(at), ActionById: by, TicketId: ticketId, KBArticleId: null, KBArticleKey: '', AuthorId: by, Created: iso(at) });
  };

  const notify = (event, ticketId, at, by, target, extra = {}) => {
    if (iso(at) < NOTIFICATIONS_FROM) return;
    const toRole = typeof target === 'string';
    if (!toRole && target === by) return;
    const Message = messageFor(event, { 'Ticket ID': number(ticketId), 'Display Name': nameOf(by), ...extra });
    notifications.push({
      Title: Message, Recipient: toRole ? `HD-${target}s` : nameOf(target), RecipientEmail: toRole ? '' : mailOf(target),
      HD_Role: toRole ? target : 'Agent', NotificationType: event, Message,
      IsRead: !toRole && at < Date.parse('2026-12-22T12:00:00Z'), CreatedDate: iso(at), TicketIDId: ticketId, AuthorId: by, Created: iso(at),
    });
  };

  const linksTo = (primaryId) => links.filter((link) => link.PrimaryTicketId === primaryId && link.LinkedTicketId);
  const addLink = (at, by, fields) => {
    links.push({ Id: links.length + 1, Title: `${number(fields.PrimaryTicketId)} ${fields.Kind}`, ExpectedPersonId: null, LinkedAt: null, CopiedUntil: null, MirroredStatus: '', IsOpen: true, ...fields, AuthorId: by, Created: iso(at) });
    return links.at(-1);
  };

  /** A linked ticket is a mirror: it shows status, agent and solution of the main ticket and has no due date. */
  const mirror = (primary, at, by) => {
    for (const link of linksTo(primary.Id).filter((item) => item.IsOpen)) {
      const linked = tickets.get(link.LinkedTicketId);
      const status = primary.Status === 'Closed' ? 'Merged' : primary.Status;
      Object.assign(linked, { Status: status, AssignedAgentId: primary.AssignedAgentId, ResolvedDate: primary.ResolvedDate, ResolutionNotes: primary.ResolutionNotes, SLADueDate: null, Modified: iso(at), EditorId: by });
      if (status === 'Merged') linked.ClosedDate = iso(at);
      Object.assign(link, { MirroredStatus: status, IsOpen: status !== 'Merged' });
    }
  };

  /** Copies a staff entry to the requester's column of the ticket and of every linked ticket. */
  const publish = (ticketId, entry) => {
    for (const id of [ticketId, ...linksTo(ticketId).map((link) => link.LinkedTicketId)]) {
      if (!threads.has(id)) threads.set(id, []);
      threads.get(id).push(entry);
    }
  };

  const setStatus = (ticket, status, at, by) => {
    const old = ticket.Status;
    if (old === status) return;
    if (old === 'Pending') {
      const paused = workingTimeBetween(Date.parse(ticket.PendingSince), at, SLA_CONFIG);
      ticket.SLADueDate = iso(addWorkingTime(Date.parse(ticket.SLADueDate), paused, SLA_CONFIG));
      ticket.PendingSince = null;
    }
    if (status === 'Pending') ticket.PendingSince = iso(at);
    if (status === 'Assigned' || (!ticket.AssignedDate && ticket.AssignedAgentId)) ticket.AssignedDate = iso(at);
    if (status === 'InProgress') ticket.InProgressDate = iso(at);
    if (status === 'Resolved') ticket.ResolvedDate = iso(at);
    if (status === 'Closed') ticket.ClosedDate = iso(at);
    ticket.Status = status;
    const action = { Resolved: 'Resolved', Escalated: 'Escalated' }[status] ?? 'StatusChanged';
    addAudit(ticket.Id, at, by, action, old, status, `Status changed from ${old} to ${status}`);
    mirror(ticket, at, by);
  };

  const assign = (ticket, agent, at, by) => {
    const previous = ticket.AssignedAgentId;
    ticket.AssignedAgentId = agent;
    ticket.AssignedDate = iso(at);
    addAudit(ticket.Id, at, by, 'Assigned', previous ? nameOf(previous) : '', nameOf(agent), previous ? 'Reassigned' : 'Assigned');
    if (ticket.Status === 'New') setStatus(ticket, 'Assigned', at, by);
    notify('Assigned', ticket.Id, at, by, agent);
  };

  const addComment = (ticket, at, by, text, flags = {}) => {
    const id = comments.length + 1;
    touch(ticket.Id, at, by);
    comments.push({ Id: id, Title: `Reply: ${number(ticket.Id)}`, TicketLookupId: ticket.Id, CommentText: html(text), CommentDate: iso(at), CommentById: by, CommentType: 'Reply', IsImportant: !!flags.important, IsUrgent: !!flags.urgent, AuthorId: by, Created: iso(at) });
    if (flags.urgent) addAudit(ticket.Id, at, by, 'UrgentComment', '', '', 'Urgent reply added');
    return id;
  };

  const staffReply = (ticket, at, by, text, flags) => {
    const id = addComment(ticket, at, by, text, flags);
    publish(ticket.Id, { id: String(id), at: iso(at), by: nameOf(by), kind: 'reply', html: html(text) });
  };

  const addFile = (ticket, at, by, name) => {
    ticket.Attachments = true;
    ticket.AttachmentFiles.push({ FileName: name, ServerRelativeUrl: `/sites/it-helpdesk/Lists/HD_Tickets/Attachments/${ticket.Id}/${name}`, Length: Buffer.byteLength(FILE_TEXT[name]) });
    files.push({ path: `tickets/${ticket.Id}/${name}`, text: FILE_TEXT[name] });
    addAudit(ticket.Id, at, by, 'AttachmentUploaded', '', name, 'File added');
  };

  const statusEntry = (ticket, at, by, kind, text) => publish(ticket.Id, { id: `${kind}-${ticket.Id}-${at}`, at: iso(at), by: nameOf(by), kind, html: html(text) });

  const actions = {
    create(ticket, at, story) {
      const [category] = story.category.split('/');
      if (story.options.raisedBy) addLink(at, ticket.AuthorId, { PrimaryTicketId: ticket.Id, LinkedTicketId: null, Kind: 'raisedFor', ExpectedPersonId: story.requester });
      addAudit(ticket.Id, at, ticket.AuthorId, 'Created', '', 'New', `Created through ${ticket.SourceChannel}`);
      const agent = automaticAgent(ticket.Id, category, ticket.SubCategoryId, at);
      if (story.options.confirms || story.events.some(([action]) => action === 'spam')) return;
      if (agent) assign(ticket, agent, at, ticket.AuthorId);
      else for (const role of ['Supervisor', 'Agent']) notify('UnAssigned', ticket.Id, at, ticket.AuthorId, role);
    },
    start(ticket, at) {
      setStatus(ticket, 'InProgress', at, ticket.AssignedAgentId);
      statusEntry(ticket, at, ticket.AssignedAgentId, 'status', 'Work on this ticket has started.');
    },
    reply: (ticket, at, story, text, flags) => staffReply(ticket, at, ticket.AssignedAgentId, text, flags),
    ask(ticket, at, story, text) {
      staffReply(ticket, at, ticket.AssignedAgentId, text);
      setStatus(ticket, 'Pending', at, ticket.AssignedAgentId);
      statusEntry(ticket, at, ticket.AssignedAgentId, 'status', 'We need more information from you. The clock is stopped.');
    },
    user(ticket, at, story, text, flags) {
      addComment(ticket, at, ticket.RequesterId, text, flags);
      if (ticket.Status === 'Pending' && !ticket.MergedIntoTicketID) setStatus(ticket, 'InProgress', at, ticket.RequesterId);
      notify('Reply', ticket.Id, at, ticket.RequesterId, ticket.AssignedAgentId);
    },
    note(ticket, at, story, text, by = ticket.AssignedAgentId, flags = {}) {
      notes.push({ Id: notes.length + 1, Title: `Note: ${number(ticket.Id)}`, TicketLookupId: ticket.Id, CommentText: html(text), IsImportant: !!flags.important, IsUrgent: !!flags.urgent, CopiedFrom: '', AttachmentFiles: [], AuthorId: by, Created: iso(at) });
      notify('Internal Note', ticket.Id, at, by, ticket.AssignedAgentId);
    },
    assign: (ticket, at, story, agent, by) => assign(ticket, agent, at, by),
    priority(ticket, at, story, value, by) {
      addAudit(ticket.Id, at, by, 'FieldChanged', ticket.Priority, value, 'Priority changed');
      ticket.Priority = value;
      if (!ticket.IsEscalated) ticket.SLADueDate = iso(addWorkingDays(Date.parse(ticket.CreatedDate), SLA_DAYS[value], SLA_CONFIG));
    },
    escalate(ticket, at, story, by) {
      setStatus(ticket, 'Escalated', at, by);
      ticket.IsEscalated = true;
      ticket.SLADueDate = iso(addWorkingDays(at, ESCALATION.rescheduleDays, SLA_CONFIG));
      notify('Escalated', ticket.Id, at, by, ticket.AssignedAgentId);
      notify('Escalated', ticket.Id, at, by, 'Supervisor');
    },
    resolve(ticket, at, story, text) {
      ticket.ResolutionNotes = html(text);
      setStatus(ticket, 'Resolved', at, ticket.AssignedAgentId);
      statusEntry(ticket, at, ticket.AssignedAgentId, 'status', `Resolved: ${text}`);
    },
    close(ticket, at, story, score, comment = '') {
      // A ticket raised for somebody is closed by that person, on the linked ticket, and keeps the score there.
      const personal = linksTo(ticket.Id).find((link) => link.Kind === 'raisedFor');
      const own = personal ? tickets.get(personal.LinkedTicketId) : ticket;
      Object.assign(own, { SatisfactionScore: score ?? null, SatisfactionComment: comment });
      setStatus(ticket, 'Closed', at, own.RequesterId);
    },
    reopen(ticket, at, story, text) {
      addComment(ticket, at, ticket.RequesterId, text);
      const waited = workingTimeBetween(Date.parse(ticket.ResolvedDate), at, SLA_CONFIG);
      ticket.SLADueDate = iso(addWorkingTime(Date.parse(ticket.SLADueDate), waited, SLA_CONFIG));
      Object.assign(ticket, { Status: 'New', ReopenCount: ticket.ReopenCount + 1, ResolvedDate: null });
      addAudit(ticket.Id, at, ticket.RequesterId, 'Reopened', 'Resolved', 'New', 'Reopened by the requester within 48 hours');
      notify('Reopened', ticket.Id, at, ticket.RequesterId, ticket.AssignedAgentId);
    },
    merge(primary, at, story, keys, by) {
      for (const key of keys) {
        const linked = tickets.get(idByKey.get(key));
        addLink(at, by, { PrimaryTicketId: primary.Id, LinkedTicketId: linked.Id, Kind: 'merge', LinkedAt: iso(at), CopiedUntil: iso(at) });
        linked.MergedIntoTicketID = primary.Id;
        if (!threads.has(linked.Id)) threads.set(linked.Id, []);
        threads.get(linked.Id).push({ id: `merged-${linked.Id}-${at}`, at: iso(at), by: nameOf(by), kind: 'merged', html: html('We work on this problem in another ticket that is already open. You receive all our replies here.') });
        for (const comment of comments.filter((item) => item.TicketLookupId === linked.Id)) {
          notes.push({ Id: notes.length + 1, Title: `Note: ${number(primary.Id)}`, TicketLookupId: primary.Id, CommentText: comment.CommentText, IsImportant: comment.IsImportant, IsUrgent: comment.IsUrgent, CopiedFrom: `${number(linked.Id)}#${comment.Id}`, AttachmentFiles: [], AuthorId: by, Created: iso(at) });
        }
        // Files go to an internal note, never to the main ticket: its requester could open them there.
        if (linked.AttachmentFiles.length) {
          const id = notes.length + 1;
          const copies = linked.AttachmentFiles.map((file) => ({ ...file, ServerRelativeUrl: `/sites/it-helpdesk/Lists/HD_TicketNotes/Attachments/${id}/${file.FileName}` }));
          notes.push({ Id: id, Title: `Note: ${number(primary.Id)}`, TicketLookupId: primary.Id, CommentText: html(`Files from ${number(linked.Id)}`), IsImportant: false, IsUrgent: false, CopiedFrom: `${number(linked.Id)}#files`, AttachmentFiles: copies, AuthorId: by, Created: iso(at) });
          files.push(...copies.map((file) => ({ path: `notes/${id}/${file.FileName}`, text: FILE_TEXT[file.FileName] })));
        }
        addAudit(linked.Id, at, by, 'Merged', '', number(primary.Id), 'Same problem, reported by several people');
      }
      primary.MergedTicketCount += keys.length;
      addAudit(primary.Id, at, by, 'Merged', '', keys.map((key) => number(idByKey.get(key))).join(', '), 'Same problem, reported by several people');
      mirror(primary, at, by);
    },
    confirmed(primary, at, story, key, by) {
      const linked = tickets.get(idByKey.get(key));
      Object.assign(links.find((link) => link.PrimaryTicketId === primary.Id), { LinkedTicketId: linked.Id, LinkedAt: iso(at) });
      // The confirmation is empty at first; the staff browser copies these fields once from the main ticket.
      Object.assign(linked, { Title: primary.Title, Description: primary.Description, Priority: primary.Priority, DepartmentId: primary.DepartmentId, SubCategoryId: primary.SubCategoryId, MergedIntoTicketID: primary.Id });
      primary.MergedTicketCount = 1;
      threads.set(linked.Id, [...(threads.get(primary.Id) ?? [])]);
      addAudit(primary.Id, at, by, 'FieldChanged', '', number(linked.Id), 'The person confirmed the ticket');
      mirror(primary, at, by);
    },
    spam: (ticket, at, story, by) => setStatus(ticket, 'Spam', at, by),
    file(ticket, at, story, who, name) {
      const by = who === 'user' ? ticket.RequesterId : ticket.AssignedAgentId;
      addFile(ticket, at, by, name);
      if (who === 'agent') publish(ticket.Id, { id: `file-${ticket.Id}-${at}`, at: iso(at), by: nameOf(by), kind: 'file', html: html(name) });
      else notify('Attachment', ticket.Id, at, by, ticket.AssignedAgentId);
    },
  };

  const queue = TICKETS.flatMap((story, index) => timeline(story, index + 1)).sort((a, b) => a.at - b.at || a.id - b.id);
  for (const { at, id, action, args } of queue) {
    const story = TICKETS[id - 1];
    if (action === 'create') {
      const [category, subCategory] = story.category.split('/');
      const { options } = story;
      tickets.set(id, {
        Id: id, Title: story.title, Description: html(story.description), Priority: story.priority, Status: 'New', TicketType: story.type,
        RequesterEmail: mailOf(story.requester), RequesterId: story.requester, AssignedAgentId: null,
        DepartmentId: CATEGORY_ROWS.find((row) => row[1] === category)[0], SubCategoryId: SUB_CATEGORIES.find((row) => row[1] === subCategory)[0],
        CreatedDate: iso(at), AssignedDate: null, InProgressDate: null, ResolvedDate: null, ClosedDate: null,
        SLADueDate: iso(addWorkingDays(at, SLA_DAYS[story.priority], SLA_CONFIG)), PendingSince: null, FirstReplyDue: null, FirstReplyDate: null, IsEscalated: false, ReopenCount: 0,
        ResolutionNotes: '', SatisfactionScore: null, SatisfactionComment: '', SourceChannel: options.source ?? 'Portal',
        AIResolutionShown: !!options.ai, AIResolutionText: options.ai ?? '', MergedIntoTicketID: null, MergedTicketCount: 0,
        TicketID0: number(id), ConvertToKB: 'Pending', PublicThread: '',
        RaisedForId: options.raisedBy ? story.requester : null, RaisedForEmail: options.raisedBy ? mailOf(story.requester) : '',
        SourceTicketNumber: options.confirms ? number(idByKey.get(options.confirms)) : '',
        Attachments: false, AttachmentFiles: [], AuthorId: options.raisedBy ?? story.requester, EditorId: options.raisedBy ?? story.requester, Created: iso(at), Modified: iso(at),
      });
    }
    const ticket = tickets.get(id);
    actions[action](ticket, at, story, ...args);
  }

  const now = Date.parse(SITE.referenceNow);
  for (const ticket of tickets.values()) {
    ticket.PublicThread = threads.has(ticket.Id) ? JSON.stringify(threads.get(ticket.Id)) : '';
    const state = slaState(ticket, now, SLA_CONFIG);
    if (state !== 'Breached' && state !== 'AtRisk') continue;
    const due = Date.parse(ticket.SLADueDate);
    const total = workingTimeBetween(Date.parse(ticket.CreatedDate), due, SLA_CONFIG);
    const at = state === 'Breached' ? addWorkingTime(due, workingDayLength(SLA_CONFIG) / 60, SLA_CONFIG) : addWorkingTime(Date.parse(ticket.CreatedDate), total * 0.76, SLA_CONFIG);
    const event = state === 'Breached' ? 'SLA Breached' : 'SLA Warning';
    if (ticket.AssignedAgentId) notify(event, ticket.Id, at, 41, ticket.AssignedAgentId);
    notify(event, ticket.Id, at, ticket.AssignedAgentId ?? 41, 'Supervisor');
  }
  return { tickets: [...tickets.values()], comments, notes, links, audit, notifications, files };
}
