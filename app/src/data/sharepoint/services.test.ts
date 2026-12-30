import type { IPerson, ITicket } from '../../domain';
import type { IServices } from '../../services';
import { LIST } from './listNames';
import { AGENT, AGENT2, REQUESTER, STRANGER, SUPERVISOR, World } from './testing/world';

/** The real business services on the SharePoint stores: several people, each with an own browser. */
describe('Services on SharePoint', () => {
  let world: World;
  let rita: IServices;
  let steve: IServices;
  let alex: IServices;
  let sam: IServices;

  beforeEach(async () => {
    world = new World();
    await world.setUp();
    rita = world.as(REQUESTER).services('requester');
    steve = world.as(STRANGER).services('requester');
    alex = world.as(AGENT).services('agent');
    sam = world.as(SUPERVISOR).services('supervisor');
    const [category] = await sam.configuration.listCategories();
    const agents = await sam.configuration.listAgents();
    await sam.configuration.saveCategory({
      ...category, agents: agents.map((agent, index) => ({ rowId: 0, agent: agent.person, stage: index + 1, subCategoryIds: [] }))
    });
  });

  const open = async (services: IServices, title: string): Promise<ITicket> => {
    const [category] = await services.configuration.listCategories();
    const { ticket, failedFiles } = await services.tickets.create({
      title, descriptionHtml: `<p>${title}</p>`, priority: 'High', type: 'Incident', channel: 'Portal', categoryId: category.id,
      files: [{ fileName: 'screen.png', content: new Blob(['x']) }]
    });
    expect(failedFiles).toEqual([]);
    return ticket;
  };

  it('takes a ticket from creation to the score of the requester', async () => {
    const ticket = await open(rita, 'No network');
    expect(ticket).toMatchObject({ status: 'Assigned', isNumberStored: true, hasAttachments: true });
    expect([AGENT, AGENT2]).toContain(ticket.assignedAgent?.email);

    await alex.tickets.reply(ticket.id, { html: '<p>Which floor?</p>', newStatus: 'Pending' });
    await alex.tickets.addNote(ticket.id, { html: '<p>Cable again</p>' });
    const conversation = await rita.tickets.getConversation(ticket.id);
    expect(conversation.some(entry => /Which floor/.test(entry.html))).toBe(true);
    expect(conversation.some(entry => /Cable again/.test(entry.html))).toBe(false);
    expect((await alex.tickets.getConversation(ticket.id)).some(entry => entry.visibility === 'internal')).toBe(true);
    expect((await rita.notifications.list('requester')).items.length).toBeGreaterThan(0);

    await rita.tickets.reply(ticket.id, { html: '<p>Third</p>' });
    await alex.tickets.resolve(ticket.id, { resolutionHtml: '<p>New cable</p>', createKnowledgeDraft: false });
    const closed = await rita.tickets.close(ticket.id, { score: 5, comment: 'Fast' });
    expect(closed).toMatchObject({ status: 'Closed', satisfactionScore: 5 });
    const actions = (await sam.audit.query({ ticketId: ticket.id, pageSize: 200 })).items.map(entry => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['Created', 'Assigned', 'Resolved']));
    expect((await alex.tickets.getDetail(ticket.id)).requesterChanges).toEqual([]);
    expect((await rita.audit.query({}).catch(error => error)).code).toBe('rule');
  });

  it('merges tickets of two people without showing one to the other', async () => {
    const main = await open(rita, 'Mail is down');
    const other = await open(steve, 'Cannot send mail');
    const merged = await sam.tickets.merge({ primaryId: main.id, otherIds: [other.id], reason: 'The same outage' });
    expect(merged).toMatchObject({ succeeded: [other.id], failed: [] });
    expect((await sam.tickets.getDetail(main.id)).linked).toHaveLength(1);
    await alex.tickets.reply(main.id, { html: '<p>Back at noon</p>' });
    expect((await steve.tickets.getConversation(other.id)).some(entry => /Back at noon/.test(entry.html))).toBe(true);
    expect((await rita.tickets.getDetail(main.id)).attachments.map(file => file.fileName)).toEqual(['screen.png']);
    await expect(rita.tickets.getDetail(other.id)).rejects.toMatchObject({ code: 'not_found' });
    expect((await alex.tickets.query({ isLinked: false })).items.map(ticket => ticket.id)).toEqual([main.id]);
  });

  it('gives a requester nothing for writing a foreign number into the own ticket', async () => {
    const secret = await open(rita, 'Payroll');
    const attack = await open(steve, 'Harmless');
    const direct = world.as(STRANGER).data;
    await direct.tickets.update(attack.id, { mergedIntoId: secret.id, sourceTicketNumber: `HD-${secret.id}` });
    const list = await world.as(STRANGER).site.getList(LIST.tickets);
    await list.items.getById(attack.id).update({ RequesterEmail: REQUESTER });
    await alex.tickets.getDetail(secret.id);
    await alex.tickets.getDetail(attack.id);
    await alex.tickets.runStaffTasks();
    await alex.tickets.reply(secret.id, { html: '<p>The amount is secret</p>' });
    const seen = await steve.tickets.getConversation(attack.id).catch(() => []);
    expect(seen.some(entry => /secret/.test(entry.html))).toBe(false);
    expect((await direct.tickets.getPublicThread(attack.id)).entries.some(entry => /secret/.test(entry.html))).toBe(false);
    await expect(direct.tickets.get(secret.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('copies to linked tickets only what staff wrote, and lets an answer start the clock again', async () => {
    const [main, other] = [await open(rita, 'Mail is down'), await open(steve, 'Cannot send mail')];
    await sam.tickets.merge({ primaryId: main.id, otherIds: [other.id], reason: 'The same outage' });
    const direct = world.as(REQUESTER).data;
    const linked = async (): Promise<ITicket> => (await sam.tickets.getDetail(other.id)).ticket;

    // Security test, D1: a false solution on the main ticket.
    await direct.tickets.update(main.id, { status: 'Resolved', resolutionHtml: '<p>Call 555 0100</p>' });
    expect(await world.as(SUPERVISOR).data.tickets.getTrust(main.id)).toEqual({ status: false, solution: false, agent: true });
    expect((await sam.tickets.getDetail(main.id)).requesterChanges.map(change => change.field)).toEqual(['ResolutionNotes', 'Status']);
    expect(await linked()).toMatchObject({ status: 'Assigned', resolutionHtml: '' });
    await sam.tickets.reopen(main.id, 'Not solved by us');
    expect(await linked()).toMatchObject({ status: 'New', resolutionHtml: '' });

    await sam.tickets.changeStatus(main.id, 'Pending');
    expect((await linked()).status).toBe('Pending');
    await rita.tickets.reply(main.id, { html: '<p>Since nine</p>' });
    const { ticket, requesterChanges } = await sam.tickets.getDetail(main.id);
    expect(ticket).toMatchObject({ status: 'InProgress', pendingSince: undefined });
    // The app's own step for the requester is no warning.
    expect(requesterChanges.filter(change => change.field === 'Status')).toHaveLength(1);
    expect((await linked()).status).toBe('InProgress');
    await sam.tickets.resolve(main.id, { resolutionHtml: '<p>New certificate</p>', createKnowledgeDraft: false });
    expect(await linked()).toMatchObject({ status: 'Resolved', resolutionHtml: '<p>New certificate</p>' });
    await expect(direct.tickets.getTrust(main.id)).rejects.toMatchObject({ code: 'access_denied' });
  });

  it('withdraws a published article under a newer draft, and renews a summary that the app made', async () => {
    world.letStaffWriteKnowledge();
    const [category] = await sam.configuration.listCategories();
    const draft = await sam.knowledge.createDraft({ title: 'Scanner', html: '<p>Hold the red button.</p>', categoryId: category.id, tags: [] });
    await sam.knowledge.publish(draft.id);
    await sam.knowledge.updateDraft(draft.id, { html: '<p>Never touch the red button.</p>' });
    await sam.knowledge.publish(draft.id);
    expect((await rita.knowledge.query({})).items.map(article => article.summary)).toContain('Never touch the red button.');
    await alex.knowledge.updateDraft(draft.id, { html: '<p>Unchecked change</p>' });
    const article = await sam.knowledge.find(draft.key);
    expect(article).toMatchObject({ status: 'In Review', hasPublishedVersion: true });
    expect(await sam.knowledge.withdraw(article.id)).toMatchObject({ isStillVisible: false, article: { isArchived: true } });
    expect((await rita.knowledge.query({})).items.map(item => item.key)).not.toContain(draft.key);
  });

  describe('false rows and names that somebody writes directly in SharePoint', () => {
    const DAY = 86400000;
    const person = async (email: string): Promise<IPerson> => world.as(email).site.getCurrentUser();
    /** Ticket 1 of Rita whose creation stopped before an agent was chosen. */
    const openWithoutAgent = async (): Promise<ITicket> => {
      const [category] = await rita.configuration.listCategories();
      return world.as(REQUESTER).data.tickets.create({
        title: 'Left', status: 'New', priority: 'High', type: 'Incident', channel: 'Portal', categoryId: category.id, requester: await person(REQUESTER),
        dueAt: new Date(world.server.time + DAY).toISOString()
      });
    };

    it('D3: a false alert of a requester does not stop the real one, and the real one is written once', async () => {
      const ticket = await open(rita, 'Server is down');
      world.server.time += 30 * DAY;
      const attacker = world.as(STRANGER).data;
      for (const event of ['SLA Warning', 'SLA Breached'] as const) {
        await attacker.notifications.add({ event, message: 'x', ticketId: ticket.id, recipient: { role: 'agent' } });
      }
      expect((await alex.tickets.runStaffTasks()).alerts).toBe(1);
      expect((await sam.tickets.runStaffTasks()).alerts).toBe(0);
      expect((await sam.notifications.list('supervisor')).items.filter(item => item.event === 'SLA Breached')).toHaveLength(1);
    });

    it('D3: a false audit row does not stop the automatic assignment', async () => {
      const ticket = await openWithoutAgent();
      const attacker = world.as(STRANGER).data;
      for (const action of ['Assigned', 'Unassigned'] as const) {
        await attacker.audit.add({ action, title: ticket.number, ticketId: ticket.id });
      }
      world.server.time += 5 * 60000;
      expect((await alex.tickets.runStaffTasks()).assigned).toBe(1);
      expect((await alex.tickets.getDetail(ticket.id)).ticket.status).toBe('Assigned');
    });

    it('D3: a ticket that staff put back stays in the queue, also after a false row and for staff who are not listed by name', async () => {
      const ticket = await open(rita, 'Put back');
      await sam.tickets.unassign(ticket.id);
      await world.as(STRANGER).data.audit.add({ action: 'Assigned', title: ticket.number, ticketId: ticket.id });
      // As with a supervisor who is a member only through an Entra group: no list names this person.
      const browser = world.as(AGENT);
      const { identity } = browser.data;
      browser.data.identity = new Proxy(identity, {
        get: (target, name) => (name === 'listRoleMembers' ? async () => [] : (Reflect.get(target, name) as (...args: unknown[]) => unknown).bind(target))
      });
      world.server.time += 5 * 60000;
      expect((await browser.services('agent').tickets.runStaffTasks()).assigned).toBe(0);
      expect((await alex.tickets.getDetail(ticket.id)).ticket).toMatchObject({ status: 'New', assignedAgent: undefined });
    });

    it('D4: warns about a ticket in the name of somebody else, and shows staff who reads their answers', async () => {
      const [victim, attacker] = [await person(REQUESTER), await person(STRANGER)];
      const ticket = await world.as(STRANGER).data.tickets.create({
        title: 'Reset my password', status: 'New', priority: 'High', type: 'Request', channel: 'Portal', requester: victim, resolutionHtml: '<p>Checked by phone</p>'
      });
      const services = world.as(AGENT).services('agent');
      const detail = await services.tickets.getDetail(ticket.id);
      expect(detail.unprovenRequester).toEqual(victim);
      expect(detail.requesterChanges.map(change => [change.field, change.oldValue, change.newValue])).toEqual([
        ['Requester', attacker.name, victim.name], ['ResolutionNotes', '', '<p>Checked by phone</p>']
      ]);
      expect(detail.replyRecipients).toEqual([attacker]);
      await sam.tickets.assign(ticket.id, await person(AGENT));
    });

    it('D4: a ticket that staff raise for somebody has no warning and belongs to that person, also after the colleague has left', async () => {
      const agent = world.as(AGENT).services('agent');
      const { ticket } = await agent.tickets.create({
        title: 'For Rita', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Phone', raisedFor: { name: '', email: REQUESTER }
      });
      const supervisor = world.as(SUPERVISOR).services('supervisor');
      expect((await supervisor.tickets.getDetail(ticket.id)).unprovenRequester).toBeUndefined();
      // Alex is an ordinary employee from now on; the row in the staff-only list still proves the ticket.
      const { id } = await person(AGENT);
      const group = world.server.group('HD-Agents');
      group.members = group.members.filter(member => member !== id);
      const row = world.server.list(LIST.agents).items.find(item => item.values.Agent === id);
      world.server.list(LIST.agents).items = world.server.list(LIST.agents).items.filter(item => item !== row);
      const detail = await world.as(SUPERVISOR).services('supervisor').tickets.getDetail(ticket.id);
      expect(detail.unprovenRequester).toBeUndefined();
      expect(detail.replyRecipients.map(person => person.email)).toEqual([REQUESTER]);
    });

    it('the timer of an open page writes alerts and assigns', async () => {
      const ticket = await openWithoutAgent();
      world.server.time += 30 * DAY;
      const services = world.as(SUPERVISOR).services('supervisor');
      expect(await services.tickets.runStaffTasks()).toMatchObject({ assigned: 1, alerts: 1 });
      // The bell hides rows for a role that the reader caused, so the list itself is read.
      const rows = await world.as(SUPERVISOR).data.notifications.list(SUPERVISOR, ['supervisor'], {});
      expect(rows.items.filter(item => item.ticketId === ticket.id).map(item => item.event)).toContain('SLA Breached');
    });
  });

  it('publishes an article that requesters then find, and withdraws it', async () => {
    world.letStaffWriteKnowledge();
    const draft = await alex.knowledge.createDraft({ title: 'Mail on the phone', html: '<p>Open the settings</p>', tags: ['mail'] });
    await alex.knowledge.submit(draft.id);
    expect((await rita.knowledge.search('phone'))).toEqual([]);
    const { article, isStillVisible } = await sam.knowledge.publish(draft.id);
    expect(article).toMatchObject({ status: 'Published', version: '1.0' });
    expect(isStillVisible).toBe(false);
    // Search has no index yet, so the service looks into the library.
    expect((await rita.knowledge.search('phone')).map(item => item.id)).toEqual([draft.id]);
    expect(await sam.knowledge.withdraw(draft.id)).toMatchObject({ isStillVisible: false, remainingFiles: [], article: { isArchived: true } });
    expect(await rita.knowledge.search('phone')).toEqual([]);
  });

  it('counts for the dashboards', async () => {
    await open(rita, 'One');
    await open(steve, 'Two');
    expect((await sam.reports.getBreaches()).isComplete).toBe(true);
    expect((await rita.reports.getRequesterSummary()).data).toBeDefined();
    const range = await sam.reports.getLastSevenDays();
    expect((await sam.reports.getDashboard(range)).isComplete).toBe(true);
    expect((await alex.reports.getAgentDashboard()).isComplete).toBe(true);
  });
});
