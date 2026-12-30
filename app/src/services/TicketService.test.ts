import { createWorld, type ITestSession, type ITestWorld } from '../testing/harness';
import { HARDWARE, NETWORK, people, VPN } from '../testing/seed';
import type { INewTicket, ITicket } from '../domain';

const input: INewTicket = {
  title: 'VPN down', descriptionHtml: '<p>It does not connect</p>', priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal'
};
const create = async (session: ITestSession, changes: Partial<INewTicket> = {}): Promise<ITicket> =>
  (await session.services.tickets.create({ ...input, ...changes })).ticket;
const file = (name: string): { fileName: string; content: Blob } => ({ fileName: name, content: new Blob(['content']) });

describe('TicketService', () => {
  let world: ITestWorld;
  beforeEach(() => {
    world = createWorld();
  });

  describe('creating', () => {
    it('gives number, due date and an agent by turn, writes the audit log and tells the agent', async () => {
      const rita = world.as('rita');
      const first = await create(rita);
      const second = await create(rita);
      expect(first.number).toBe('HD-1');
      expect(first.status).toBe('Assigned');
      expect(first.dueAt).toBeDefined();
      // Ticket 1 of two agents goes to the second one, ticket 2 to the first.
      expect([first.assignedAgent?.email, second.assignedAgent?.email]).toEqual([people.ben.email, people.ana.email]);
      expect(world.db.tables.audit.map(entry => entry.action)).toEqual(['Created', 'Assigned', 'Created', 'Assigned']);
      expect(world.db.tables.notifications.map(row => [row.event, row.recipientEmail])).toEqual([['Assigned', people.ben.email], ['Assigned', people.ana.email]]);
    });

    it('stores only allowed HTML', async () => {
      const ticket = await create(world.as('rita'), { descriptionHtml: '<p onclick="x()">Hi<script>bad()</script><a href="javascript:x">y</a></p>' });
      expect(ticket.descriptionHtml).toBe('<p>Hi<a>y</a></p>');
    });

    it('refuses files that are not allowed before anything is saved', async () => {
      await expect(create(world.as('rita'), { files: [file('tool.exe')] })).rejects.toMatchObject({ code: 'rule', rule: 'files' });
      expect(world.db.tables.tickets).toHaveLength(0);
    });

    it('does not create a second ticket when the answer of the first save was lost', async () => {
      const rita = world.as('rita');
      let calls = 0;
      Object.defineProperty(rita.data, 'tickets', {
        value: new Proxy(rita.data.tickets, {
          get: (target, name) => (name !== 'create' ? Reflect.get(target, name) : async (fields: Parameters<typeof target.create>[0]) => {
            calls++;
            await target.create(fields);
            throw new Error('connection lost');
          })
        })
      });
      const { ticket } = await rita.services.tickets.create(input);
      expect(calls).toBe(1);
      expect(ticket.number).toBe('HD-1');
      expect(world.db.tables.tickets).toHaveLength(1);
    });

    it('leaves a ticket without mapped agents open and tells supervisors and available agents', async () => {
      const ticket = await create(world.as('rita'), { categoryId: HARDWARE, subCategoryId: undefined });
      expect(ticket.status).toBe('New');
      expect(ticket.assignedAgent).toBeUndefined();
      expect(world.db.tables.notifications.map(row => row.toRole ?? row.recipientEmail)).toEqual(['supervisor', people.ana.email, people.ben.email]);
    });
  });

  describe('who sees what', () => {
    it('hides tickets of other people from requesters, and from staff who work as requester', async () => {
      const ticket = await create(world.as('rita'));
      const ravi = world.as('ravi').services.tickets;
      expect((await ravi.query({})).items).toHaveLength(0);
      await expect(ravi.getDetail(ticket.id)).rejects.toMatchObject({ code: 'not_found' });
      const sueAsRequester = world.as('sue', 'requester').services.tickets;
      expect((await sueAsRequester.query({})).items).toHaveLength(0);
      await expect(sueAsRequester.getDetail(ticket.id)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('shows replies of staff to the requester, and never an internal note', async () => {
      const rita = world.as('rita');
      const ticket = await create(rita);
      const ben = world.as('ben');
      await ben.services.tickets.reply(ticket.id, { html: '<p>Please restart</p>' });
      world.clock.addHours(1);
      await ben.services.tickets.addNote(ticket.id, { html: '<p>Secret remark</p>' });
      world.clock.addHours(1);
      await rita.services.tickets.reply(ticket.id, { html: '<p>Done</p>' });
      const forRita = await rita.services.tickets.getConversation(ticket.id);
      expect(forRita.map(entry => entry.html)).toEqual(['<p>Please restart</p>', '<p>Done</p>']);
      const forBen = await ben.services.tickets.getConversation(ticket.id);
      expect(forBen.map(entry => [entry.visibility, entry.fromRequester])).toEqual([['public', false], ['internal', false], ['public', true]]);
      await expect(rita.data.notes.listByTicket(ticket.id)).rejects.toMatchObject({ code: 'access_denied' });
    });

    it('shows a reply once when an agent answers the own ticket', async () => {
      const ticket = await create(world.as('ben', 'requester'));
      await world.as('ben').services.tickets.reply(ticket.id, { html: '<p>Solved it myself</p>' });
      const seen = await world.as('ben', 'requester').services.tickets.getConversation(ticket.id);
      expect(seen.filter(entry => entry.html === '<p>Solved it myself</p>')).toHaveLength(1);
    });

    it('marks a comment that a stranger wrote on a ticket', async () => {
      const ticket = await create(world.as('rita'));
      await world.as('ravi').data.comments.add({ ticketId: ticket.id, html: '<p>Hello</p>' });
      const [entry] = await world.as('ben').services.tickets.getConversation(ticket.id);
      expect(entry.isForeign).toBe(true);
    });

    it('gives requesters their messages from the public thread', async () => {
      const rita = world.as('rita');
      const ticket = await create(rita);
      world.clock.addHours(1);
      await world.as('ben').services.tickets.reply(ticket.id, { html: '<p>Hello</p>' });
      expect(await rita.services.notifications.countUnread('requester')).toBe(1);
      world.clock.addHours(1);
      await rita.services.notifications.markAllRead('requester');
      expect(await rita.services.notifications.countUnread('requester')).toBe(0);
    });
  });

  describe('status', () => {
    it('needs a solution to resolve, lets the requester close with a score, and records both', async () => {
      const rita = world.as('rita');
      const ticket = await create(rita);
      const ben = world.as('ben').services.tickets;
      await expect(ben.resolve(ticket.id, { resolutionHtml: '<p> </p>', createKnowledgeDraft: false })).rejects.toMatchObject({ rule: 'resolutionRequired' });
      await ben.resolve(ticket.id, { resolutionHtml: '<p>New profile</p>', createKnowledgeDraft: false });
      const closed = await rita.services.tickets.close(ticket.id, { score: 5, comment: 'Great' });
      expect(closed).toMatchObject({ status: 'Closed', satisfactionScore: 5, satisfactionComment: 'Great' });
    });

    it('creates a knowledge draft from the solution when asked', async () => {
      const ticket = await create(world.as('rita'));
      const { article, ticket: resolved } = await world.as('ben').services.tickets.resolve(ticket.id, { resolutionHtml: '<p>New profile</p>', createKnowledgeDraft: true });
      expect(article).toMatchObject({ status: 'Draft', sourceTicketId: ticket.id, title: 'VPN down' });
      expect(resolved.knowledgeDraft).toBe('Yes');
    });

    it('lets the requester reopen for five days only', async () => {
      const rita = world.as('rita');
      const ticket = await create(rita);
      await world.as('ben').services.tickets.resolve(ticket.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      world.clock.addHours(5 * 24 - 1);
      expect(await rita.services.tickets.reopen(ticket.id, 'Still broken')).toMatchObject({ status: 'New', reopenCount: 1 });
      await world.as('ben').services.tickets.resolve(ticket.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      world.clock.addHours(5 * 24 + 1);
      await expect(rita.services.tickets.reopen(ticket.id, '')).rejects.toMatchObject({ rule: 'reopenWindowExpired' });
    });

    it('refuses to overwrite the change of a colleague', async () => {
      const ticket = await create(world.as('rita'));
      const ben = world.as('ben');
      await expect(ben.data.tickets.update(ticket.id, { priority: 'Low' }, '1')).rejects.toMatchObject({ code: 'conflict' });
    });

    it('names every failure of a bulk action', async () => {
      const rita = world.as('rita');
      const [first, second] = [await create(rita), await create(rita)];
      const sue = world.as('sue').services.tickets;
      await sue.resolve(first.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      const result = await sue.bulk([first.id, second.id], { kind: 'priority', priority: 'Low' });
      expect(result.succeeded).toEqual([second.id]);
      expect(result.failed).toEqual([{ id: first.id, code: 'rule', message: 'transition' }]);
    });
  });

  describe('linked tickets', () => {
    const merge = async (): Promise<{ main: ITicket; other: ITicket }> => {
      const main = await create(world.as('rita'));
      const other = await create(world.as('ravi'), { title: 'VPN is broken', files: [file('screen.png')] });
      await world.as('ravi').services.tickets.reply(other.id, { html: '<p>Private detail of Ravi</p>' });
      world.clock.addHours(1);
      const result = await world.as('sue').services.tickets.merge({ primaryId: main.id, otherIds: [other.id], reason: 'Same outage of the VPN' });
      expect(result).toEqual({ succeeded: [other.id], failed: [] });
      world.clock.addHours(1);
      return { main, other };
    };

    it('mirrors the main ticket and copies text and files to internal notes only', async () => {
      const { main, other } = await merge();
      const sue = world.as('sue').services.tickets;
      expect((await sue.getDetail(other.id)).ticket).toMatchObject({ mergedIntoId: main.id, status: 'Assigned', assignedAgent: { email: people.ben.email } });
      expect((await sue.getDetail(main.id)).attachments).toHaveLength(0);
      const notes = world.db.tables.notes.filter(note => note.ticketId === main.id);
      expect(notes).toHaveLength(2);
      expect(notes[0].html).toMatch(/Written by .+ on [A-Z][a-z]{2} \d+, \d{4}, \d+:\d{2} [AP]M\./);
      expect(notes[1].attachments.map(item => item.fileName)).toEqual(['[HD-2]-screen.png']);
      const forRita = await world.as('rita').services.tickets.getConversation(main.id);
      expect(JSON.stringify(forRita)).not.toContain('Ravi');
    });

    it('sends a reply to both requesters, and each sees nothing of the other', async () => {
      const { main, other } = await merge();
      const sue = world.as('sue').services.tickets;
      expect((await sue.getDetail(main.id)).replyRecipients.map(person => person.email)).toEqual([people.rita.email, people.ravi.email]);
      await sue.reply(main.id, { html: '<p>Fixed at noon</p>' });
      const forRavi = await world.as('ravi').services.tickets.getConversation(other.id);
      expect(forRavi.some(entry => entry.html === '<p>Fixed at noon</p>')).toBe(true);
      expect(JSON.stringify(forRavi)).not.toContain('Rita');
    });

    it('sends nothing to a requester who writes a foreign ticket number into an own ticket', async () => {
      const main = await create(world.as('rita'));
      const ravi = world.as('ravi');
      const attack = await create(ravi, { title: 'Attack' });
      await ravi.data.tickets.update(attack.id, { mergedIntoId: main.id, sourceTicketNumber: main.number });
      const sue = world.as('sue').services.tickets;
      await sue.reply(main.id, { html: '<p>Confidential</p>' });
      expect(await ravi.services.tickets.getConversation(attack.id)).toHaveLength(0);
      // The hourly check removes the false mark, so the ticket cannot hide from the queue.
      await sue.runStaffTasks();
      expect((await sue.getDetail(attack.id)).ticket.mergedIntoId).toBeUndefined();
      expect(await ravi.services.tickets.getConversation(attack.id)).toHaveLength(0);
    });

    it('carries reopening by the linked person to the main ticket', async () => {
      const { main, other } = await merge();
      const sue = world.as('sue').services.tickets;
      await sue.resolve(main.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      expect((await world.as('ravi').services.tickets.getDetail(other.id)).ticket.status).toBe('Resolved');
      await world.as('ravi').services.tickets.reopen(other.id, 'Not fixed');
      const detail = await sue.getDetail(main.id);
      expect(detail.ticket).toMatchObject({ status: 'New', reopenCount: 1 });
      expect(detail.linked[0].ticket?.status).toBe('New');
    });

    it('turns the linked ticket into Merged when the main ticket is closed', async () => {
      const { main, other } = await merge();
      const sue = world.as('sue').services.tickets;
      await sue.resolve(main.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      await sue.close(main.id);
      expect((await world.as('ravi').services.tickets.getDetail(other.id)).ticket.status).toBe('Merged');
    });

    it('explains why a merge is refused', async () => {
      const main = await create(world.as('rita'));
      const other = await create(world.as('ravi'));
      const sue = world.as('sue').services.tickets;
      await sue.resolve(other.id, { resolutionHtml: '<p>Done</p>', createKnowledgeDraft: false });
      expect(await sue.checkMerge({ primaryId: main.id, otherIds: [other.id], reason: '' })).toMatchObject({ allowed: false, reason: 'mergeResolved', ticketId: other.id });
    });
  });

  describe('ticket for somebody else', () => {
    const raise = (): Promise<ITicket> => create(world.as('ana', 'agent'), { raisedFor: { email: people.rita.email, name: '' }, channel: 'Phone' });

    it('lets only the named person confirm, and then shows all replies', async () => {
      const main = await raise();
      expect(main).toMatchObject({ requester: { email: people.rita.email }, createdBy: { email: people.ana.email } });
      const sue = world.as('sue').services.tickets;
      await sue.reply(main.id, { html: '<p>We are on it</p>' });
      const wrong = await world.as('ravi').services.tickets.confirmRaisedTicket(main.number);
      const right = await world.as('rita').services.tickets.confirmRaisedTicket(main.number);
      expect((await world.as('rita').services.tickets.confirmRaisedTicket(main.number)).id).toBe(right.id);
      world.clock.addHours(1);
      await sue.runStaffTasks();
      const detail = await world.as('rita').services.tickets.getDetail(right.id);
      expect(detail.ticket).toMatchObject({ title: 'VPN down', mergedIntoId: main.id });
      expect((await world.as('rita').services.tickets.getConversation(right.id)).some(entry => entry.html === '<p>We are on it</p>')).toBe(true);
      const refused = (await sue.getDetail(wrong.id)).ticket;
      expect(refused.mergedIntoId).toBeUndefined();
      // An ordinary ticket from now on, although nobody could be chosen: with a due date, which its owner can read.
      expect([refused.status, refused.assignedAgent, !!refused.dueAt]).toEqual(['New', undefined, true]);
      expect(detail.ticket.dueAt).toBeUndefined();
      expect((await world.as('ravi').services.tickets.getConversation(wrong.id))).toHaveLength(0);
      const notes = (): number => world.db.tables.notes.filter(note => note.ticketId === wrong.id).length;
      expect(notes()).toBe(1);
      // Another staff browser checks the ticket again. SharePoint has put its own element around the text by then.
      world.db.tables.notes.forEach(note => { note.html = `<div class="ExternalClass0A1B">${note.html}</div>`; });
      await world.as('ana', 'agent').services.tickets.runStaffTasks();
      expect(notes()).toBe(1);
    });
  });

  describe('work of staff browsers', () => {
    it('sends each due-date alert once, also with two browsers open', async () => {
      const ticket = await create(world.as('rita'), { priority: 'Critical' });
      const [sue, ana] = [world.as('sue').services.tickets, world.as('ana').services.tickets];
      world.clock.addHours(24 * 3);
      const results = [await sue.runStaffTasks(), await ana.runStaffTasks()];
      expect(results.map(result => result.alerts)).toEqual([1, 0]);
      const rows = world.db.tables.notifications.filter(row => row.event === 'SLA Breached');
      expect(rows.map(row => row.toRole ?? row.recipientEmail)).toEqual([ticket.assignedAgent?.email, 'supervisor']);
    });

    it('assigns a ticket whose creation was interrupted, but not one that staff put back', async () => {
      const rita = world.as('rita');
      const left = await rita.data.tickets.create({ title: 'Left', status: 'New', categoryId: NETWORK, priority: 'Low' });
      const returned = await create(rita);
      const sue = world.as('sue').services.tickets;
      await sue.unassign(returned.id);
      world.clock.addHours(1);
      expect((await sue.runStaffTasks()).assigned).toBe(1);
      expect((await sue.getDetail(left.id)).ticket).toMatchObject({ status: 'Assigned', isNumberStored: true });
      const { ticket } = await sue.getDetail(returned.id);
      expect([ticket.status, ticket.assignedAgent]).toEqual(['New', undefined]);
    });

    it('lists tickets that wait too long and closes them on demand', async () => {
      const ticket = await create(world.as('rita'));
      const sue = world.as('sue').services.tickets;
      await sue.changeStatus(ticket.id, 'Pending');
      expect(await sue.listStalePending()).toHaveLength(0);
      world.clock.addHours(121);
      expect((await sue.listStalePending())[0]).toMatchObject({ stage: 'close', pendingHours: 121 });
      expect(await sue.closeStalePending([ticket.id])).toEqual({ succeeded: [ticket.id], failed: [] });
      expect((await sue.getDetail(ticket.id)).ticket.status).toBe('Closed');
    });
  });
});
