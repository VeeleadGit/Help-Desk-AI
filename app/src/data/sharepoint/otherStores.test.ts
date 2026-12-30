import { AppError, type NotificationEvent } from '../../domain';
import { LIST_THRESHOLD, translateError } from './errors';
import { LIST } from './listNames';
import { AGENT, type ISession, OWNER, REQUESTER, STRANGER, SUPERVISOR, World } from './testing/world';

describe('Other lists on SharePoint', () => {
  let world: World;
  let agent: ISession;
  let supervisor: ISession;
  let requester: ISession;

  beforeEach(async () => {
    world = new World();
    await world.setUp();
    agent = world.as(AGENT);
    supervisor = world.as(SUPERVISOR);
    requester = world.as(REQUESTER);
  });

  it('works out the roles from effective permissions, also through a group in a group', async () => {
    expect(await agent.data.identity.getCurrentUser()).toMatchObject({ roles: ['requester', 'agent'], isSiteOwner: false, person: { email: AGENT } });
    expect((await supervisor.data.identity.getCurrentUser()).roles).toEqual(['requester', 'agent', 'supervisor']);
    expect((await requester.data.identity.getCurrentUser()).roles).toEqual(['requester']);
    expect(await world.as(OWNER).data.identity.getCurrentUser()).toMatchObject({ roles: ['requester', 'agent', 'supervisor'], isSiteOwner: true });
  });

  it('reads the site, its time zone and the members of a role', async () => {
    expect(await agent.data.identity.getSiteInfo()).toMatchObject({ siteTitle: 'Helpdesk', timeZone: { id: 'Europe/Berlin' }, siteUrl: agent.site.url });
    expect((await agent.data.identity.listRoleMembers('agent')).map(person => person.name)).toEqual(['Alex Agent', 'Bea Agent']);
    expect(await agent.data.identity.searchPeople('steve', 5)).toEqual([{ id: 0, name: 'Steve Stranger', email: STRANGER }]);
    expect(await agent.data.identity.searchPeople('s', 5)).toEqual([]);
    expect(await agent.data.identity.resolvePerson('nobody@example.com')).toBeUndefined();
    expect((await agent.data.identity.resolvePerson(STRANGER))?.id).toBeGreaterThan(0);
  });

  describe('settings', () => {
    it('reads all settings of a start with one request and reports damaged text', async () => {
      const { settings } = supervisor.data;
      await supervisor.site.getLists();
      const position = world.server.requests.length;
      const [days, branding] = await Promise.all([settings.read('sla_targets'), settings.read('branding')]);
      expect(days).toMatchObject({ Critical: { isAroundTheClock: true } });
      expect(branding).toBeUndefined();
      expect(world.server.requests.length - position).toBe(1);
      await settings.write('branding', { productTitle: 'IT Desk', logoUrl: '', assistantName: '', colors: 'app' });
      await settings.write('branding', { productTitle: 'Service Desk', logoUrl: '', assistantName: '', colors: 'app' });
      expect(await settings.read('branding')).toMatchObject({ productTitle: 'Service Desk' });
      const rows = world.server.list(LIST.config).items.filter(item => item.values.Title === 'branding');
      expect(rows).toHaveLength(1);
      rows[0].values.ConfigValue = '<div>{</div>';
      await expect(settings.read('branding')).rejects.toMatchObject({ code: 'validation' });
      await expect(agent.data.settings.write('branding', { productTitle: 'x', logoUrl: '', assistantName: '', colors: 'app' })).rejects.toMatchObject({ code: 'access_denied' });
    });

    it('lets only the site owner change the AI connection', async () => {
      const { aiConnection } = world.as(OWNER).data;
      await aiConnection.write('connection', { endpoint: 'https://x.azurewebsites.net' });
      expect(await requester.data.aiConnection.read('connection')).toEqual({ endpoint: 'https://x.azurewebsites.net' });
      await expect(supervisor.data.aiConnection.write('connection', {})).rejects.toMatchObject({ code: 'access_denied' });
      await aiConnection.remove('connection');
      expect(await aiConnection.read('connection')).toBeUndefined();
      expect(await requester.data.aiConnection.getTarget()).toEqual({
        siteId: 'contoso.sharepoint.com,aaaaaaaa-0000-4000-8000-000000000001,bbbbbbbb-0000-4000-8000-000000000002',
        libraryId: world.server.list(LIST.knowledge).id
      });
    });

    it('keeps the state of each person apart', async () => {
      await agent.data.userState.write('pins', { agent: [3] });
      await agent.data.userState.write('pins', { agent: [3, 4] });
      await world.as(OWNER).data.userState.write('pins', { supervisor: [9] });
      expect(await agent.data.userState.read('pins')).toEqual({ agent: [3, 4] });
      // The owner may see every row, but gets the own one.
      expect(await world.as(OWNER).data.userState.read('pins')).toEqual({ supervisor: [9] });
      expect(await requester.data.userState.read('pins')).toBeUndefined();
    });
  });

  describe('categories and agents', () => {
    it('keeps one row per agent behind a main row that never changes', async () => {
      const { reference } = supervisor.data;
      const alex = await agent.site.getCurrentUser();
      const sub = await reference.saveSubCategory({ id: 0, name: 'Laptop', categoryId: (await reference.listCategories())[0].id, isActive: true });
      const saved = await reference.saveCategory({
        id: 0, name: 'Printing', description: 'printer', iconName: 'Print', sortOrder: 5, isActive: true,
        agents: [{ rowId: 0, agent: alex, stage: 1, subCategoryIds: [sub.id] }, { rowId: 0, agent: { id: 0, name: 'Bea', email: 'bea.agent@example.com' }, stage: 2, subCategoryIds: [] }]
      });
      expect(saved.agents.map(entry => [entry.agent.name, entry.stage, entry.subCategoryIds])).toEqual([['Alex Agent', 1, [sub.id]], ['Bea Agent', 2, []]]);
      expect(saved.agents[0].rowId).toBe(saved.id);
      expect((await reference.listCategories())[0]).toEqual(saved);

      // Without its agent the main row stays, because tickets point to it.
      const smaller = await reference.saveCategory({ ...saved, name: 'Printers', agents: [saved.agents[1]] });
      expect(smaller).toMatchObject({ id: saved.id, name: 'Printers', agents: [{ rowId: saved.agents[1].rowId, stage: 2 }] });
      const none = await reference.saveCategory({ ...smaller, agents: [], isActive: false });
      expect(none).toMatchObject({ id: saved.id, agents: [], isActive: false });
      expect(world.server.list(LIST.categories).items.filter(item => item.values.CategoryName === 'Printers')).toHaveLength(1);
      await reference.deleteCategory(saved.id);
      expect((await reference.listCategories()).some(category => category.id === saved.id)).toBe(false);
      await expect(reference.deleteCategory(saved.id)).rejects.toMatchObject({ code: 'not_found' });
      await expect(agent.data.reference.saveSubCategory({ ...sub, id: 0 })).rejects.toMatchObject({ code: 'access_denied' });
    });

    it('stores agents', async () => {
      const { reference } = supervisor.data;
      const [first] = await reference.listAgents();
      await reference.saveAgent({ ...first, availability: 'Busy', specializations: ['VPN', 'Mail, calendar'], maxOpenTickets: 3 });
      expect((await reference.listAgents())[0]).toMatchObject({ availability: 'Busy', specializations: ['VPN', 'Mail calendar'], maxOpenTickets: 3 });
      await reference.deleteAgent(first.id);
      expect(await reference.listAgents()).toHaveLength(1);
    });
  });

  describe('logs', () => {
    it('delivers notifications to one person or a role', async () => {
      const alex = await agent.site.getCurrentUser();
      const rita = await requester.site.getCurrentUser();
      const ticket = await requester.data.tickets.create({ title: 'x' });
      const add = (event: NotificationEvent, recipient: Parameters<typeof agent.data.notifications.add>[0]['recipient']): Promise<void> =>
        requester.data.notifications.add({ event, message: `About ${event}`, ticketId: ticket.id, recipient });
      await add('Assigned', { person: alex });
      await add('UnAssigned', { role: 'agent' });
      await add('Escalated', { role: 'supervisor' });
      const { items } = await agent.data.notifications.list(AGENT, ['agent'], {});
      expect(items).toEqual([
        expect.objectContaining({ event: 'UnAssigned', toRole: 'agent', byEmail: REQUESTER, isRead: false, ticketId: ticket.id }),
        expect.objectContaining({ event: 'Assigned', toRole: undefined, message: 'About Assigned' })
      ]);
      await agent.data.notifications.markRead(items.map(item => item.id));
      expect((await agent.data.notifications.list(AGENT, ['agent'], {})).items.map(item => item.isRead)).toEqual([false, true]);
      expect(await agent.data.notifications.exists(ticket.id, 'Escalated', '2026-01-01T00:00:00Z', [alex, rita])).toBe(true);
      // Everybody may add rows, so only those of the named writers count.
      expect(await agent.data.notifications.exists(ticket.id, 'Escalated', '2026-01-01T00:00:00Z', [alex])).toBe(false);
      expect(await agent.data.notifications.exists(ticket.id, 'Escalated', '2027-01-01T00:00:00Z', [alex, rita])).toBe(false);
      expect((await requester.data.notifications.list(AGENT, ['agent'], {})).items.length).toBe(2); // Only the rows the requester wrote.
    });

    it('writes the audit log and searches in all texts', async () => {
      const long = 'x'.repeat(300);
      await agent.data.audit.add({ action: 'Config Updated', title: 'Settings', oldValue: long, newValue: 'short', details: 'changed\nlines' });
      await supervisor.data.audit.add({ action: 'Assigned', title: 'HD-1', ticketId: (await requester.data.tickets.create({ title: 'x' })).id });
      const all = await supervisor.data.audit.query({});
      expect(all.items.map(entry => [entry.action, entry.by.email])).toEqual([['Assigned', SUPERVISOR], ['Config Updated', AGENT]]);
      expect(all.items[1].oldValue).toHaveLength(255);
      expect(all.items[1].details).toContain(long);
      expect((await supervisor.data.audit.query({ text: 'LINES' })).items).toHaveLength(1);
      expect((await supervisor.data.audit.query({ byEmail: AGENT, actions: ['Config Updated'] })).items).toHaveLength(1);
      expect((await supervisor.data.audit.query({ byEmail: 'nobody@example.com' })).items).toEqual([]);
      expect((await supervisor.data.audit.query({ range: { from: '2027-01-01T00:00:00Z' } })).items).toEqual([]);
      expect((await requester.data.audit.query({})).items).toEqual([]);
    });

    it('keeps one row per assistant session and empties old texts for good', async () => {
      await requester.data.aiLog.save({ sessionId: "a'b", outcome: 'open', question: 'My password?' });
      await requester.data.aiLog.save({ sessionId: "a'b", outcome: 'solved', answer: 'Reset it' });
      await agent.data.aiLog.save({ sessionId: 'other', outcome: 'not_found' });
      expect((await agent.data.aiLog.query({})).items).toHaveLength(1);
      const { items } = await supervisor.data.aiLog.query({ outcomes: ['solved'] });
      expect(items).toEqual([expect.objectContaining({ question: 'My password?', answer: 'Reset it', outcome: 'solved', requester: expect.objectContaining({ email: REQUESTER }) })]);
      expect(items[0].endedAt).toBeDefined();
      expect(await supervisor.data.aiLog.clearTextBefore('2026-01-01T00:00:00Z')).toBe(0);
      expect(await supervisor.data.aiLog.clearTextBefore('2027-01-01T00:00:00Z')).toBe(1);
      expect((await supervisor.data.aiLog.query({ outcomes: ['solved'] })).items[0]).toMatchObject({ question: '', answer: '' });
    });
  });
});

describe('Errors', () => {
  const http = (status: number, code: string = '', headers: Record<string, string> = {}): unknown => ({
    isHttpRequestError: true, status, message: `Error making HttpClient request in queryable [${status}]  ::> {"odata.error":{"code":"${code}, X","message":{"value":"Text"}}}`,
    response: { headers: { get: (name: string) => headers[name] ?? null } }
  });

  it.each([
    [401, '', 'access_denied'], [403, '', 'access_denied'], [404, '', 'not_found'], [412, '', 'conflict'], [423, '', 'conflict'], [429, '', 'throttled'],
    [503, '', 'throttled'], [500, '-2147024860', 'throttled'], [400, '-2130575257', 'conflict'], [400, '-2130575338', 'not_found'], [500, '-1', 'unexpected']
  ])('translates %s %s to %s', (status, code, expected) => {
    expect(translateError(http(status, code)).code).toBe(expected);
  });

  it('keeps the reference and the waiting time', () => {
    expect(translateError(http(429, '', { 'Retry-After': '30', SPRequestGuid: 'abc' }))).toMatchObject({ retryAfterSeconds: 30, reference: 'abc', message: 'Text' });
    expect(translateError(http(500, '-2147024860')).rule).toBe(LIST_THRESHOLD);
    expect(translateError(new TypeError('Failed to fetch')).code).toBe('offline');
    const own = new AppError('rule', 'x');
    expect(translateError(own)).toBe(own);
  });
});
