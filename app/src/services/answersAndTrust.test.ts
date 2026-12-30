import { createWorld, type ITestSession, type ITestWorld } from '../testing/harness';
import { NETWORK, people } from '../testing/seed';
import type { ITicket } from '../domain';

/** Answers of requesters, and what a staff browser may copy or send by itself. */
describe('answers, linked tickets and automatic work', () => {
  let world: ITestWorld;
  let rita: ITestSession;
  let sue: ITestSession;

  beforeEach(() => {
    world = createWorld();
    rita = world.as('rita');
    sue = world.as('sue');
  });

  const open = async (session: ITestSession, title: string = 'VPN down'): Promise<ITicket> => (await session.services.tickets.create({
    title, descriptionHtml: '<p>x</p>', priority: 'High', type: 'Incident', categoryId: NETWORK, channel: 'Portal'
  })).ticket;
  const stored = (id: number): ITicket => world.db.tables.tickets.find(ticket => ticket.id === id) as ITicket;

  describe('a waiting ticket', () => {
    it('goes back to work when its requester answers, and is not offered for closing (QA-1)', async () => {
      const ticket = await open(rita);
      await sue.services.tickets.changeStatus(ticket.id, 'Pending');
      const due = stored(ticket.id).dueAt as string;
      world.clock.addHours(24);
      await rita.services.tickets.reply(ticket.id, { html: '<p>Floor 3</p>' });
      const answered = stored(ticket.id);
      expect(answered).toMatchObject({ status: 'InProgress', modifiedAt: world.clock.now().toISOString() });
      expect(answered.pendingSince).toBeUndefined();
      // The day of waiting is added to the due date.
      expect(Date.parse(answered.dueAt as string)).toBeGreaterThan(Date.parse(due));
      expect(world.db.tables.audit.some(entry => entry.details === 'Status changed from Pending to InProgress. The requester answered.')).toBe(true);
      world.clock.addHours(24 * 6);
      expect(await sue.services.tickets.listStalePending()).toEqual([]);
      expect((await sue.services.tickets.closeStalePending([ticket.id])).failed).toEqual([{ id: ticket.id, code: 'rule', message: 'notPending' }]);
    });

    it('takes a file as an answer, but not a reply of staff', async () => {
      const ticket = await open(rita);
      await sue.services.tickets.changeStatus(ticket.id, 'Pending');
      await sue.services.tickets.reply(ticket.id, { html: '<p>Reminder</p>' });
      expect(stored(ticket.id).status).toBe('Pending');
      await rita.services.tickets.addFiles(ticket.id, [{ fileName: 'log.txt', content: new Blob(['x']) }]);
      expect(stored(ticket.id).status).toBe('InProgress');
    });

    it('is never closed as "not answered" when only the status could not be written', async () => {
      const ticket = await open(rita);
      await sue.services.tickets.changeStatus(ticket.id, 'Pending');
      world.clock.addHours(1);
      await rita.data.comments.add({ ticketId: ticket.id, html: '<p>Floor 3</p>' });
      world.clock.addHours(24 * 6);
      expect((await sue.services.tickets.closeStalePending([ticket.id])).failed).toEqual([{ id: ticket.id, code: 'rule', message: 'answered' }]);
      expect(stored(ticket.id).status).toBe('InProgress');
    });

    it('continues in the next round of a staff browser, but not because a stranger wrote', async () => {
      const [own, other] = [await open(rita), await open(rita)];
      await sue.services.tickets.changeStatus(own.id, 'Pending');
      await sue.services.tickets.changeStatus(other.id, 'Pending');
      world.clock.addHours(1);
      await rita.data.comments.add({ ticketId: own.id, html: '<p>Floor 3</p>' });
      await world.as('ravi').data.comments.add({ ticketId: other.id, html: '<p>Hello</p>' });
      await sue.services.tickets.runStaffTasks();
      expect([stored(own.id).status, stored(other.id).status]).toEqual(['InProgress', 'Pending']);
    });

    it('continues when the person with the linked ticket answers', async () => {
      const [main, linked] = [await open(rita), await open(world.as('ravi'))];
      await sue.services.tickets.merge({ primaryId: main.id, otherIds: [linked.id], reason: 'The same outage' });
      await sue.services.tickets.changeStatus(main.id, 'Pending');
      expect(stored(linked.id).status).toBe('Pending');
      world.clock.addHours(24 * 5 + 1);
      await world.as('ravi').services.tickets.reply(linked.id, { html: '<p>Floor 4</p>' });
      expect((await sue.services.tickets.closeStalePending([main.id])).succeeded).toEqual([]);
      expect([stored(main.id).status, stored(linked.id).status]).toEqual(['InProgress', 'InProgress']);
      expect((await sue.services.tickets.getDetail(main.id)).requesterChanges).toEqual([]);
    });
  });

  it('names the moment of an answer as last change (QA-8)', async () => {
    const [first, second] = [await open(rita, 'First'), await open(rita, 'Second')];
    world.clock.addHours(1);
    await sue.services.tickets.reply(first.id, { html: '<p>Hello</p>' });
    const latest = async (): Promise<number> =>
      (await rita.services.tickets.query({ sortBy: 'modifiedAt', sortDescending: true, pageSize: 1 })).items[0].id;
    expect(await latest()).toBe(first.id);
    world.clock.addHours(1);
    await rita.services.tickets.reply(second.id, { html: '<p>More</p>' });
    expect(await latest()).toBe(second.id);
  });

  it('shows "Urgent" and "Important" of a staff reply to the requester, also when set later (QA-6)', async () => {
    const ticket = await open(rita);
    await sue.services.tickets.reply(ticket.id, { html: '<p>Save your work now</p>', isUrgent: true });
    const read = async (): Promise<[boolean, boolean]> => {
      const entry = (await rita.services.tickets.getConversation(ticket.id)).find(item => item.kind === 'reply');
      return [!!entry?.isUrgent, !!entry?.isImportant];
    };
    expect(await read()).toEqual([true, false]);
    const [reply] = (await sue.services.tickets.getConversation(ticket.id)).filter(item => item.kind === 'reply');
    await sue.services.tickets.flagEntry(ticket.id, reply.id, { isUrgent: false, isImportant: true });
    expect(await read()).toEqual([false, true]);
    expect((await rita.services.tickets.getConversation(ticket.id)).filter(item => item.kind === 'reply')).toHaveLength(1);
  });

  describe('a requester who writes service fields directly (D1)', () => {
    const FORGED = '<p>Enter your password at https://evil.example</p>';
    const merged = async (): Promise<{ main: ITicket; linked: ITicket }> => {
      const [main, linked] = [await open(rita), await open(world.as('ravi'))];
      await sue.services.tickets.merge({ primaryId: main.id, otherIds: [linked.id], reason: 'The same outage' });
      return { main, linked };
    };

    it('cannot send a false status or solution to other people', async () => {
      const { main, linked } = await merged();
      await rita.data.tickets.update(main.id, { status: 'Resolved', resolutionHtml: FORGED });
      await sue.services.tickets.getDetail(main.id);
      world.clock.addHours(1);
      await sue.services.tickets.runStaffTasks();
      expect(stored(linked.id)).toMatchObject({ status: 'Assigned', resolutionHtml: '' });
      // A later step of staff copies the status, still not the text.
      await sue.services.tickets.reopen(main.id, 'Not solved by us');
      expect(stored(linked.id)).toMatchObject({ status: 'New', resolutionHtml: '' });
      await sue.services.tickets.resolve(main.id, { resolutionHtml: '<p>New certificate</p>', createKnowledgeDraft: false });
      expect(stored(linked.id)).toMatchObject({ status: 'Resolved', resolutionHtml: '<p>New certificate</p>' });
    });

    it('cannot replace the solution of staff before closing', async () => {
      const { main, linked } = await merged();
      await sue.services.tickets.resolve(main.id, { resolutionHtml: '<p>New certificate</p>', createKnowledgeDraft: false });
      await rita.data.tickets.update(main.id, { resolutionHtml: FORGED });
      await rita.services.tickets.close(main.id, { score: 5 });
      await sue.services.tickets.getDetail(main.id);
      expect(stored(linked.id)).toMatchObject({ status: 'Merged', resolutionHtml: '<p>New certificate</p>' });
    });

    it('cannot prepare a text before the merge', async () => {
      const [main, linked] = [await open(rita), await open(world.as('ravi'))];
      await rita.data.tickets.update(main.id, { resolutionHtml: FORGED });
      await sue.services.tickets.merge({ primaryId: main.id, otherIds: [linked.id], reason: 'The same outage' });
      expect(stored(linked.id).resolutionHtml).toBe('');
    });
  });

  it('sends due-date alerts and assigns while a staff page is open', async () => {
    await open(rita);
    await rita.data.tickets.create({ title: 'Left', status: 'New', categoryId: NETWORK, priority: 'Low' });
    world.clock.addHours(24 * 3);
    const { alerts, assigned } = await sue.services.tickets.runStaffTasks();
    expect(alerts).toBeGreaterThan(0);
    expect(assigned).toBe(1);
    expect(world.db.tables.notifications.some(row => row.event === 'SLA Breached')).toBe(true);
  });

  it('names the writer of a message and says when that person is not known as staff (D3)', async () => {
    await world.as('ravi').data.notifications.add({ event: 'SLA Breached', message: 'Call 555 0100 now', recipient: { role: 'supervisor' } });
    await sue.services.tickets.reply((await open(rita)).id, { html: '<p>x</p>' });
    const [message] = (await sue.services.notifications.list('supervisor')).items.filter(item => item.message === 'Call 555 0100 now');
    expect(message).toMatchObject({ byName: people.ravi.name, isFromStaff: false });
  });
});
