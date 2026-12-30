import type { ITicketQuery } from '../../domain';
import type { ITicketFields } from '../contracts';
import { LIST } from './listNames';
import { AGENT, AGENT2, type ISession, REQUESTER, STRANGER, SUPERVISOR, World } from './testing/world';

const file = (fileName: string, text: string = 'content'): { fileName: string; content: Blob } => ({ fileName, content: new Blob([text]) });

describe('Tickets on SharePoint', () => {
  let world: World;
  let agent: ISession;
  let requester: ISession;
  let rita: { id: number; name: string; email: string };
  const ticket = (fields: Partial<ITicketFields> = {}): ITicketFields => ({
    title: 'Printer', descriptionHtml: '<p>Broken</p>', status: 'New', priority: 'High', type: 'Incident', requester: rita, channel: 'Portal', ...fields
  });

  beforeEach(async () => {
    world = new World();
    await world.setUp();
    agent = world.as(AGENT);
    requester = world.as(REQUESTER);
    rita = await requester.site.getCurrentUser();
  });

  it('stores and reads every field', async () => {
    const [category] = await agent.data.reference.listCategories();
    const alex = await agent.site.getCurrentUser();
    const fields = ticket({
      categoryId: category.id, assignedAgent: alex, dueAt: '2026-12-24T10:00:00Z', pendingSince: '2026-12-23T10:00:00Z', assignedAt: '2026-12-23T09:30:00Z',
      isEscalated: true, reopenCount: 2, resolutionHtml: '<p>Done</p>', satisfactionScore: 4, satisfactionComment: 'Good', aiAnswerShown: true,
      aiAnswerText: 'Try this', knowledgeDraft: 'Pending', sourceTicketNumber: 'HD-9', mergedCount: 1
    });
    const created = await agent.data.tickets.create(fields);
    expect(created).toMatchObject({ ...fields, number: `HD-${created.id}`, isNumberStored: false, categoryName: category.name, createdBy: alex, hasAttachments: false });
    const updated = await agent.data.tickets.update(created.id, { number: created.number, assignedAgent: null, dueAt: null, categoryId: null, satisfactionComment: '' }, created.etag);
    expect(updated).toMatchObject({ isNumberStored: true, categoryName: '', satisfactionComment: '', title: 'Printer' });
    expect(updated.assignedAgent).toBeUndefined();
    expect(updated.dueAt).toBeUndefined();
    expect(updated.etag).not.toBe(created.etag);
  });

  it('refuses a change that is based on an old version', async () => {
    const created = await agent.data.tickets.create(ticket());
    await agent.data.tickets.update(created.id, { title: 'First' }, created.etag);
    await expect(agent.data.tickets.update(created.id, { title: 'Second' }, created.etag)).rejects.toMatchObject({ code: 'conflict' });
    const thread = await agent.data.tickets.getPublicThread(created.id);
    const entry = { id: '1', at: '2026-12-23T10:00:00.000Z', by: 'Alex', kind: 'reply' as const, html: '<p>Hello</p>' };
    await agent.data.tickets.setPublicThread(created.id, [entry], thread.etag);
    await expect(agent.data.tickets.setPublicThread(created.id, [], thread.etag)).rejects.toMatchObject({ code: 'conflict' });
    expect(await agent.data.tickets.listPublicThreads([created.id])).toEqual([{ ticketId: created.id, entries: [entry] }]);
  });

  it('shows requesters their own tickets only and gives them no staff lists', async () => {
    const own = await requester.data.tickets.create(ticket());
    const other = await world.as(STRANGER).data.tickets.create(ticket({ requester: await world.as(STRANGER).site.getCurrentUser() }));
    expect((await requester.data.tickets.query({})).items.map(item => item.id)).toEqual([own.id]);
    expect(await requester.data.tickets.count({})).toBe(1);
    expect((await agent.data.tickets.query({})).items.map(item => item.id)).toEqual([other.id, own.id]);
    await expect(requester.data.tickets.get(other.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(requester.data.tickets.update(other.id, { title: 'x' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(requester.data.notes.listByTicket(own.id)).rejects.toMatchObject({ code: 'access_denied' });
    await expect(requester.data.links.query({})).rejects.toMatchObject({ code: 'access_denied' });
    await expect(requester.data.tickets.listRequesterChanges(own.id)).rejects.toMatchObject({ code: 'access_denied' });
    await expect(requester.data.settings.write('merge_settings', { enabled: false, maxPerGroup: 1 })).rejects.toMatchObject({ code: 'access_denied' });
  });

  it('filters like the in-memory store', async () => {
    const { tickets } = agent.data;
    const alex = await agent.site.getCurrentUser();
    const [category] = await agent.data.reference.listCategories();
    const a = await tickets.create(ticket({ title: "Rita's VPN & mail", status: 'Assigned', assignedAgent: alex, dueAt: '2026-12-30T10:00:00Z' }));
    const b = await tickets.create(ticket({ title: 'Mouse', priority: 'Low', type: 'Request', categoryId: category.id, mergedIntoId: a.id, isEscalated: true, channel: 'Phone' }));
    const c = await tickets.create(ticket({ title: 'Screen', status: 'Resolved', priority: 'Critical', resolvedAt: '2026-12-23T10:00:00Z', closedAt: '2026-12-23T11:00:00Z', dueAt: '2026-12-24T10:00:00Z', requester: alex }));
    const ids = async (query: ITicketQuery): Promise<number[]> => {
      const found = (await tickets.query(query)).items.map(item => item.id);
      expect(await tickets.count(query)).toBe(found.length);
      return found;
    };
    expect(await ids({ statuses: ['New', 'Assigned'] })).toEqual([b.id, a.id]);
    expect(await ids({ assignedTo: AGENT.toUpperCase() })).toEqual([a.id]);
    expect(await ids({ assignedTo: null })).toEqual([c.id, b.id]);
    expect(await ids({ assignedTo: AGENT2 })).toEqual([]);
    expect(await ids({ isAssigned: true })).toEqual([a.id]);
    expect(await ids({ isAssigned: false })).toEqual([c.id, b.id]);
    expect(await ids({ isAssigned: true, notAssignedTo: AGENT })).toEqual([]);
    expect(await ids({ notAssignedTo: AGENT })).toEqual([c.id, b.id]);
    expect(await ids({ notAssignedTo: AGENT2 })).toEqual([c.id, b.id, a.id]);
    expect(await ids({ channels: ['Phone'] })).toEqual([b.id]);
    expect(await ids({ closed: { from: '2026-12-22T00:00:00Z' } })).toEqual([c.id]);
    expect(await ids({ assignedTo: 'nobody@example.com' })).toEqual([]);
    expect(await ids({ requesterEmail: REQUESTER })).toEqual([b.id, a.id]);
    expect(await ids({ isLinked: true })).toEqual([b.id]);
    expect(await ids({ isLinked: false })).toEqual([c.id, a.id]);
    expect(await ids({ mergedIntoId: a.id })).toEqual([b.id]);
    expect(await ids({ isEscalated: false })).toEqual([c.id, a.id]);
    expect(await ids({ categoryId: category.id, types: ['Request'], priorities: ['Low'] })).toEqual([b.id]);
    expect(await ids({ due: { to: '2026-12-25T00:00:00Z' } })).toEqual([c.id]);
    expect(await ids({ resolved: { from: '2026-12-23T00:00:00Z' } })).toEqual([c.id]);
    expect(await ids({ text: "rita's vpn &" })).toEqual([a.id]);
    expect(await ids({ text: 'alex' })).toEqual([c.id]);
    expect(await ids({ text: `HD-${b.id}` })).toEqual([b.id]);
    expect(await ids({ ids: [a.id, c.id, 999], isLinked: false })).toEqual([c.id, a.id]);
    expect(await ids({ sortBy: 'priority' })).toEqual([c.id, a.id, b.id]);
    expect(await ids({ sortBy: 'dueAt' })).toEqual([c.id, a.id, b.id]);
    expect(await ids({ sortBy: 'title', sortDescending: true })).toEqual([c.id, a.id, b.id]);
    expect(await ids({ sortBy: 'createdAt', sortDescending: false })).toEqual([a.id, b.id, c.id]);
  });

  it('turns values that somebody wrote directly into safe ones', async () => {
    const row = world.server.seed(LIST.tickets, rita.id, { Title: null, Status: 'Whatever', Priority: null, PublicThread: '{"broken', RequesterEmail: STRANGER });
    expect(await agent.data.tickets.get(row.id)).toMatchObject({ title: '', status: 'New', priority: 'Medium', type: 'Incident', requester: rita, createdBy: rita });
    expect((await agent.data.tickets.getPublicThread(row.id)).entries).toEqual([]);
  });

  it('keeps files on the ticket, refuses a used name and other hosts', async () => {
    const created = await requester.data.tickets.create(ticket());
    const stored = await requester.data.tickets.addAttachment(created.id, file('Schnappschuß #1.txt', 'hello'));
    expect(stored).toEqual({ fileName: 'Schnappschuß _1.txt', url: expect.stringMatching(/^https:\/\/contoso\.sharepoint\.com\/.*Schnappschu%C3%9F%20_1\.txt$/), sizeInBytes: 5 });
    await expect(requester.data.tickets.addAttachment(created.id, file('schnappschuß #1.TXT'))).rejects.toMatchObject({ code: 'conflict' });
    expect(await agent.data.tickets.listAttachments(created.id)).toHaveLength(1);
    expect((await agent.data.tickets.get(created.id)).hasAttachments).toBe(true);
    expect((await agent.data.tickets.readAttachment(stored)).size).toBe(5);
    await expect(world.as(STRANGER).data.tickets.readAttachment(stored)).rejects.toMatchObject({ code: 'not_found' });
    await expect(agent.data.tickets.readAttachment({ fileName: 'x', url: 'https://evil.example.com/x' })).rejects.toMatchObject({ code: 'validation' });
  });

  it('names changes that a requester made directly in SharePoint, and no others', async () => {
    const { tickets } = requester.data;
    const alex = await agent.site.getCurrentUser();
    const own = await tickets.create(ticket());
    await tickets.update(own.id, { number: own.number, status: 'Assigned', assignedAgent: alex, assignedAt: '2026-12-23T09:10:00Z' });
    await tickets.update(own.id, { status: 'Escalated', isEscalated: true, dueAt: '2026-12-24T09:00:00Z' });
    await agent.data.tickets.update(own.id, { priority: 'Critical' });
    expect(await agent.data.tickets.listRequesterChanges(own.id)).toEqual([]);
    await tickets.update(own.id, { priority: 'Low' });
    await tickets.update(own.id, { dueAt: '2027-01-24T09:00:00Z' });
    await tickets.update(own.id, { mergedIntoId: 11 });
    const changes = await agent.data.tickets.listRequesterChanges(own.id);
    expect(changes.map(change => [change.field, change.oldValue, change.newValue])).toEqual([
      ['Priority', 'Critical', 'Low'], ['SLADueDate', '2026-12-24T09:00:00Z', '2027-01-24T09:00:00Z'], ['MergedIntoTicketID', '', '11']
    ]);
    expect(changes[0].by).toEqual(rita);
    // The same changes on a ticket that a member of staff created are ordinary work.
    const staffTicket = await agent.data.tickets.create(ticket());
    await agent.data.tickets.update(staffTicket.id, { priority: 'Low' });
    expect(await agent.data.tickets.listRequesterChanges(staffTicket.id)).toEqual([]);
  });

  it('adds people from the organisation who have never been on the site', async () => {
    const bea = { id: 0, name: 'Bea Agent', email: AGENT2 };
    const created = await agent.data.tickets.create(ticket({ assignedAgent: bea, requester: { id: 0, name: 'Steve', email: STRANGER } }));
    expect(created.assignedAgent).toMatchObject({ email: AGENT2 });
    expect(created.requester.id).toBeGreaterThan(0);
    await expect(agent.data.tickets.create(ticket({ requester: { id: 0, name: 'Nobody', email: 'nobody@example.com' } }))).rejects.toMatchObject({ code: 'validation', rule: 'person' });
  });

  describe('links, replies and notes', () => {
    it('lets only one of two browsers change a link', async () => {
      const { links } = agent.data;
      const added = await links.add({ primaryTicketId: 1, linkedTicketId: 2, kind: 'merge', linkedAt: '2026-12-23T10:00:00Z', mirroredStatus: 'New', isOpen: true });
      await links.add({ primaryTicketId: 1, kind: 'raisedFor', expectedPerson: rita, linkedAt: '2026-12-23T10:00:00Z', mirroredStatus: 'New', isOpen: false });
      expect(await links.query({ primaryIds: [1] })).toHaveLength(2);
      expect(await links.query({ primaryIds: [1], isOpen: true })).toEqual([added]);
      expect((await links.query({ isOpen: false }))[0]).toMatchObject({ kind: 'raisedFor', expectedPerson: rita, linkedTicketId: undefined });
      expect(await links.query({ linkedIds: [2] })).toEqual([added]);
      expect(await links.query({ linkedIds: [] })).toEqual([]);
      const updated = await links.update(added.id, { mirroredStatus: 'Closed', isOpen: false }, added.etag);
      expect(updated).toMatchObject({ mirroredStatus: 'Closed', isOpen: false });
      await expect(world.as(SUPERVISOR).data.links.update(added.id, { isOpen: true }, added.etag)).rejects.toMatchObject({ code: 'conflict' });
    });

    it('keeps public replies and internal notes apart', async () => {
      const own = await requester.data.tickets.create(ticket());
      const reply = await requester.data.comments.add({ ticketId: own.id, html: '<p>Still broken</p>', isUrgent: true });
      expect(reply).toMatchObject({ ticketId: own.id, html: '<p>Still broken</p>', by: rita, isUrgent: true, isImportant: false, attachments: [] });
      const note = await agent.data.notes.add({ ticketId: own.id, html: '<p>Secret</p>', copiedFrom: 'HD-7#3' });
      expect(note.copiedFrom).toBe('HD-7#3');
      await agent.data.notes.addAttachment(note.id, file('log.txt'));
      expect((await agent.data.notes.listByTicket(own.id))[0].attachments.map(item => item.fileName)).toEqual(['log.txt']);
      await agent.data.comments.add({ ticketId: own.id, html: '<p>We look</p>' });
      expect((await agent.data.comments.listByTicket(own.id)).map(item => item.html)).toEqual(['<p>Still broken</p>', '<p>We look</p>']);
      // A requester cannot see the staff row; the reply reaches him or her through the public thread.
      expect(await requester.data.comments.listByTicket(own.id)).toHaveLength(1);
      expect(await agent.data.comments.setFlags(reply.id, { isUrgent: false, isImportant: true })).toMatchObject({ isUrgent: false, isImportant: true });
      await expect(requester.data.comments.setFlags(reply.id, { isUrgent: true })).rejects.toMatchObject({ code: 'access_denied' });
    });

    it('reads recent replies backwards and stops at the date', async () => {
      const own = await agent.data.tickets.create(ticket());
      for (let index = 0; index < 5; index++) {
        world.server.time += 3600000;
        await agent.data.comments.add({ ticketId: own.id, html: String(index) });
      }
      const from = new Date(world.server.time - 2.5 * 3600000).toISOString();
      const first = await agent.data.comments.listRecent(from, { pageSize: 2 });
      expect(first.items.map(item => item.html)).toEqual(['4', '3']);
      const second = await agent.data.comments.listRecent(from, { pageSize: 2, cursor: first.nextCursor });
      expect(second).toMatchObject({ items: [{ html: '2' }] });
      expect(second.nextCursor).toBeUndefined();
    });
  });
});

describe('A list with 12,000 tickets', () => {
  let world: World;
  let agent: ISession;
  const TOTAL = 12000;

  beforeAll(async () => {
    world = new World();
    await world.setUp();
    agent = world.as(AGENT);
    const alex = await agent.site.getCurrentUser();
    const rita = await world.as(REQUESTER).site.getCurrentUser();
    for (let index = 1; index <= TOTAL; index++) {
      world.server.seed(LIST.tickets, rita.id, {
        Title: `Ticket ${index}`, Status: index % 100 === 0 ? 'New' : 'Closed', Priority: index % 3 ? 'Low' : 'High', TicketID0: `HD-${index}`, Requester: rita.id,
        RequesterEmail: REQUESTER, AssignedAgent: index % 4 === 0 ? alex.id : null, SLADueDate: new Date(Date.parse('2026-01-01') + (TOTAL - index) * 60000).toISOString()
      });
    }
  });

  it('pages through everything without gaps or doubles', async () => {
    const seen: number[] = [];
    let cursor: string | undefined;
    do {
      const page = await agent.data.tickets.query({ statuses: ['Closed'], pageSize: 200, cursor });
      seen.push(...page.items.map(item => item.id));
      cursor = page.nextCursor;
    } while (cursor && seen.length < 4000);
    expect(seen).toEqual(Array.from({ length: TOTAL }, (_item, index) => TOTAL - index).filter(id => id % 100 !== 0).slice(0, seen.length));
  });

  it('uses the index when few tickets match, and ranges when many do', async () => {
    const position = world.server.requests.length;
    expect((await agent.data.tickets.query({ statuses: ['New'], pageSize: 50 })).items).toHaveLength(50);
    expect(world.server.requests.length - position).toBe(1);
    // The index of a person column does not help SharePoint: 3,000 tickets of one agent are found by ranges.
    expect(await agent.data.tickets.count({ assignedTo: AGENT })).toBe(TOTAL / 4);
    expect(await agent.data.tickets.count({ statuses: ['Closed'] })).toBe(TOTAL - TOTAL / 100);
    expect(await agent.data.tickets.count({})).toBe(TOTAL);
  });

  it('finds old tickets by text and combines filters', async () => {
    expect((await agent.data.tickets.query({ text: 'Ticket 17' })).items[0].id).toBe(1799);
    expect((await agent.data.tickets.query({ text: 'HD-17', sortBy: 'id', sortDescending: false, pageSize: 1 })).items[0].id).toBe(17);
    expect((await agent.data.tickets.query({ assignedTo: AGENT, statuses: ['New'], sortBy: 'id', sortDescending: false, pageSize: 2 })).items.map(item => item.id)).toEqual([100, 200]);
  });

  it('sorts by due date over all pages', async () => {
    const first = await agent.data.tickets.query({ sortBy: 'dueAt', pageSize: 3 });
    expect(first.items.map(item => item.id)).toEqual([12000, 11999, 11998]);
    const second = await agent.data.tickets.query({ sortBy: 'dueAt', pageSize: 3, cursor: first.nextCursor });
    expect(second.items.map(item => item.id)).toEqual([11997, 11996, 11995]);
  });

  it('serves a requester with many tickets', async () => {
    const page = await world.as(REQUESTER).data.tickets.query({ requesterEmail: REQUESTER, pageSize: 10 });
    expect(page.items).toHaveLength(10);
    expect(page.nextCursor).toBeDefined();
  });
});
