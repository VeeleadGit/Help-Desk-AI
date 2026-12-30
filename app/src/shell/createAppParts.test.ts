import { createWorld } from '../testing/harness';
import { NETWORK, VPN } from '../testing/seed';

/** Knowledge, configuration and reports with real services on in-memory lists. */
describe('services put together', () => {
  const article = { title: 'Reset the VPN', html: '<p>Restart the client. Call Rita Requester, +49 30 1234567.</p>', categoryId: NETWORK, subCategoryId: VPN, tags: ['vpn'] };

  it('lets agents write and only supervisors publish; requesters see published text only', async () => {
    const world = createWorld();
    const [ana, sue, rita] = [world.as('ana', 'agent').services.knowledge, world.as('sue').services.knowledge, world.as('rita').services.knowledge];
    const draft = await ana.createDraft(article);
    await ana.submit(draft.id);
    await expect(ana.publish(draft.id)).rejects.toMatchObject({ rule: 'role' });
    expect((await rita.query({})).items).toHaveLength(0);
    await expect(rita.getContent(draft.id)).rejects.toMatchObject({ code: 'not_found' });
    expect(await sue.publish(draft.id)).toMatchObject({ article: { status: 'Published', version: '1.0' } });
    await ana.updateDraft(draft.id, { html: '<p>New unapproved text</p>' });
    expect((await rita.getContent(draft.id)).html).toContain('Restart the client');
    expect((await rita.search('vpn')).map(item => item.id)).toEqual([draft.id]);
    expect((await rita.find(draft.key)).id).toBe(draft.id);
  });

  it('moves a withdrawn article out of reach and restores it as a new draft', async () => {
    const world = createWorld();
    const [sue, rita] = [world.as('sue').services.knowledge, world.as('rita').services.knowledge];
    const draft = await sue.createDraft(article);
    await sue.publish(draft.id);
    const change = await sue.withdraw(draft.id);
    expect(change).toMatchObject({ isStillVisible: false, remainingFiles: [], article: { isArchived: true } });
    expect(await rita.search('vpn')).toHaveLength(0);
    const restored = await sue.restoreFromArchive(change.article?.id as number);
    expect(restored).toMatchObject({ status: 'Draft', version: '0.1', hasPublishedVersion: false, key: draft.key });
    expect((await rita.query({})).items).toHaveLength(0);
  });

  it('says clearly when a withdrawn article could not be moved, and can be repeated', async () => {
    const world = createWorld();
    const session = world.as('sue');
    const sue = session.services.knowledge;
    const { id } = await sue.createDraft(article);
    await sue.publish(id);
    const real = session.data.knowledge;
    let isBroken = true;
    session.data.knowledge = new Proxy(real, {
      get: (target, name) => (name === 'archive' && isBroken ? () => Promise.reject(new Error('locked')) : Reflect.get(target, name))
    });
    expect(await sue.withdraw(id)).toMatchObject({ isStillVisible: true });
    isBroken = false;
    expect(await sue.withdraw(id)).toMatchObject({ isStillVisible: false });
  });

  it('finds personal data in a draft', async () => {
    const world = createWorld();
    const { ticket } = await world.as('rita').services.tickets.create({ title: 'VPN', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    const found = await world.as('sue').services.knowledge.findPersonalData(`${article.html}<p>rita@contoso.com on 2026-12-14</p>`, ticket.id);
    expect(found.sort()).toEqual(['+49 30 1234567', 'Rita Requester', 'rita@contoso.com']);
  });

  it('completes settings with defaults, refuses wrong values and records changes', async () => {
    const world = createWorld();
    const { configuration, audit } = world.as('sue').services;
    const targets = await configuration.get('sla_targets');
    expect(targets.Critical.solve).toEqual({ value: 4, unit: 'hours' });
    await expect(configuration.set('sla_targets', { ...targets, Critical: { ...targets.Critical, solve: { value: 0, unit: 'hours' } } }))
      .rejects.toMatchObject({ code: 'validation', rule: 'Critical.solve' });
    await configuration.set('sla_targets', { ...targets, Critical: { ...targets.Critical, solve: { value: 2, unit: 'hours' } } });
    expect((await configuration.get('sla_targets')).Critical.solve.value).toBe(2);
    expect((await audit.query({ actions: ['Config Updated'] })).items).toHaveLength(1);
    await expect(configuration.deleteCategory(NETWORK)).rejects.toMatchObject({ rule: 'inUse' });
    await expect(world.as('ana', 'agent').services.configuration.set('merge_settings', { enabled: false, maxPerGroup: 2 })).rejects.toMatchObject({ rule: 'role' });
  });

  it('stores questions of the assistant only when this is switched on', async () => {
    const world = createWorld();
    const { aiLog } = world.as('rita').services;
    await aiLog.save({ sessionId: 's1', outcome: 'open', question: 'My password is lost' });
    expect(world.db.tables.aiSessions[0].question).toBe('');
    await aiLog.report({ sessionId: 's1', outcome: 'open' });
    expect(world.db.tables.aiSessions[0].outcome).toBe('reported_harmful');
    expect(world.db.tables.notifications[0]).toMatchObject({ event: 'AI answer reported', toRole: 'supervisor' });
  });

  it('counts for reports, keeps agents to their own figures, and protects CSV cells', async () => {
    const world = createWorld();
    const rita = world.as('rita').services;
    await rita.tickets.create({ title: '=HYPERLINK("x")', descriptionHtml: '', priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal' });
    expect((await rita.reports.getRequesterSummary()).data.open).toBe(1);
    const { reports } = world.as('sue').services;
    const week = await reports.getLastSevenDays();
    expect((await reports.getDashboard(week)).data).toMatchObject({ total: 1, open: 1, unassigned: 0 });
    expect((await reports.getAgentNumbers(week)).data.map(row => [row.agent.person.name, row.open])).toEqual([['Ana Agent', 0], ['Ben Agent', 1]]);
    expect((await reports.getActivity(week)).data.pop()).toMatchObject({ date: '2026-12-14', created: 1 });
    expect((await reports.exportTickets({})).data).toContain(`"'=HYPERLINK(""x"")"`);
    expect(await reports.getRange('2026-12-01', '2026-12-02')).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T23:59:59.999Z' });
    const ana = world.as('ana', 'agent').services.reports;
    await expect(ana.getActivity(week, 'ben@contoso.com')).rejects.toMatchObject({ rule: 'role' });
    await expect(ana.getAnalytics(week)).rejects.toMatchObject({ rule: 'role' });
  });
});
