import type { AiError } from '../errors';
import { FakeRelease } from '../fake/FakeRelease';
import { createAiWorld } from '../testing/aiWorld';
import { apiAccessUrl } from './release';

const failure = (work: Promise<unknown>): Promise<string> => work.then(() => 'none', error => (error as AiError).problem ?? String(error));

describe('journey from nothing to a working assistant', () => {
  it('stores each step for the next person and stays invisible for users until the end', async () => {
    const world = createAiWorld();
    const { azure, backend, db } = world;
    const { admin } = world.as('sue').parts.ai;
    expect(await admin.getOverview()).toMatchObject({ info: { status: 'none' }, consent: undefined, publishedArticles: 1, hasApiApp: true, user: { email: 'sue@contoso.com' } });
    expect(await failure(admin.checkApprovals())).toBe('notice_missing');
    expect(await failure(admin.findInstallation())).toBe('notice_missing');
    await admin.acceptNotice();

    // Two approvals: the app says which one is missing and asks for nothing else.
    backend.tokenErrors.push(new Error('AADSTS65001: not consented'));
    azure.tokenErrors.push(new Error('AADSTS65001: not consented'));
    expect(await admin.checkApprovals()).toMatchObject({ api: { problem: 'token_not_approved' }, azure: { problem: 'azure_not_approved' } });
    expect((await admin.getOverview()).setup.approved).toBeUndefined();
    expect(await admin.checkApprovals()).toEqual({ api: undefined, azure: undefined });
    expect((await admin.getOverview()).setup.approved).toMatchObject({ by: 'Sue Supervisor' });
    expect(backend.requests).toHaveLength(0);
    expect(azure.requests).toHaveLength(0);

    azure.finish(azure.start());
    backend.tokenRequests.length = 0;
    expect(await admin.findInstallation()).toBe('done');
    // Before the test, the backend gets no token.
    expect(backend.requests.map(item => item.path)).toEqual(['/api/health']);
    expect(backend.tokenRequests).toHaveLength(0);
    expect(db.tables.aiConnection.connection).toMatchObject({ status: 'waiting', enteredBy: 'Sue Supervisor' });
    const user = world.as('rita').parts.ai.assistant;
    await user.start();
    expect(user.getState().access).toMatchObject({ mode: 'search', reason: 'none' });

    // Another browser, days later.
    const later = world.as('sue').parts.ai.admin;
    expect(await failure(later.saveConnection())).toBe('test_missing');
    expect(await failure(later.getSettings())).toBe('not_connected');
    backend.tokenErrors.push(new Error('AADSTS65001: not consented'));
    expect(await failure(later.testConnection())).toBe('token_not_approved');
    backend.faults.chat_model = { result: 'failed', code: 'deployment_not_found', fix_owner: 'azure_admin' };
    expect((await later.testConnection()).overall).toBe('failed');
    expect(await failure(later.saveConnection())).toBe('test_failed');
    delete backend.faults.chat_model;
    expect((await later.testConnection()).overall).toBe('ok');
    await later.saveConnection();
    expect((await later.getOverview()).info).toMatchObject({ status: 'connected', state: 'off' });

    await later.updateSettings({ state: 'everyone' });
    expect(db.tables.aiConnection.state).toMatchObject({ state: 'everyone' });
    const rita = world.as('rita').parts.ai.assistant;
    await rita.start();
    expect(rita.getState().access.mode).toBe('ai');
    expect(db.tables.audit.map(entry => entry.action)).toEqual(['AI Connected', 'AI State Changed']);
    expect(JSON.stringify(db.tables.aiConnection)).not.toContain('token');
  });

  it('is closed to everybody who is not site owner, before anything is sent', async () => {
    const world = createAiWorld({ connected: 'off' });
    for (const person of ['rita', 'ana'] as const) {
      const { admin } = world.as(person).parts.ai;
      const actions = [
        () => admin.getOverview(), () => admin.acceptNotice(), () => admin.testConnection(), () => admin.saveConnection(), () => admin.getSettings(),
        () => admin.updateSettings({ state: 'everyone' }), () => admin.disconnect(), () => admin.checkRelease('install'),
        () => admin.checkForUpdates(), () => admin.checkApprovals(), () => admin.listSubscriptions(), () => admin.install({} as never, () => undefined),
        () => admin.changeInstallation('update', () => undefined), () => admin.checkRun(), () => admin.findInstallation()
      ];
      for (const action of actions) {
        expect(await failure(action())).toBe('site_owner_only');
      }
    }
    expect([...world.backend.requests, ...world.azure.requests, ...world.backend.tokenRequests]).toHaveLength(0);
  });

  it.each([
    [{ status: 200, body: { hello: 1 } }, 'starting'], [{ status: 200, body: '<html>' }, 'starting'], [{ status: 503 }, 'starting'],
    [{ status: 200, body: { status: 'ok', backend_version: '3.0.0', contract_version: '3.0', min_client_version: '1.0.0' } }, 'contract_unsupported']
  ])('stores nothing while the backend does not answer as expected: %#', async (answer, expected) => {
    const world = createAiWorld();
    const { admin } = world.as('sue').parts.ai;
    await admin.acceptNotice();
    world.azure.finish(world.azure.start());
    world.backend.failNext(answer);
    expect(await admin.findInstallation().catch(error => (error as AiError).problem)).toBe(expected);
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
  });

  it('starts again with "off" when another backend is entered', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    const { admin } = world.as('sue').parts.ai;
    await admin.testConnection();
    world.azure.finish(world.azure.start());
    await admin.findInstallation();
    expect(world.db.tables.aiConnection).toMatchObject({ state: { state: 'everyone' }, connection: { status: 'waiting' } });
    (world.db.tables.aiConnection.connection as { code: { endpoint: string } }).code.endpoint = 'https://old.azurewebsites.net';
    await admin.findInstallation();
    expect(world.db.tables.aiConnection.state).toBeUndefined();
    expect(world.db.tables.aiConnection.lastTest).toBeUndefined();
  });
});

describe('state, limits and disconnect', () => {
  it('changes the state only in the backend, keeps a copy and repairs it', async () => {
    const world = createAiWorld({ connected: 'off' });
    const { admin } = world.as('sue').parts.ai;
    world.backend.settings.state = 'everyone';
    await admin.getSettings();
    expect(world.db.tables.aiConnection.state).toMatchObject({ state: 'everyone' });
    expect(await failure(admin.updateSettings({ monthly_question_limit: 5000 }))).toBe('limit_above_ceiling');
    expect((await admin.updateSettings({ monthly_question_limit: 100, daily_questions_per_user: 5 })).monthly_question_limit).toBe(100);
    world.backend.failNext({ status: 503 });
    expect(await failure(admin.updateSettings({ state: 'off' }))).toBe('unavailable');
    expect(world.db.tables.aiConnection.state).toMatchObject({ state: 'everyone' });
  });

  it('disconnects also when the backend is gone, and says so', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    const { admin } = world.as('sue').parts.ai;
    expect(await admin.disconnect()).toEqual({ isBackendOff: true });
    expect(world.backend.settings.state).toBe('off');
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    // The approvals stay, so that the setup can start again with step 3.
    expect(world.db.tables.aiConnection.setup).toMatchObject({ approved: { by: 'Sue Supervisor' } });
    const second = createAiWorld({ connected: 'everyone' });
    second.backend.tokenErrors.push(new Error('AADSTS500011'));
    expect(await second.as('sue').parts.ai.admin.disconnect()).toEqual({ isBackendOff: false });
    expect(second.db.tables.aiConnection.connection).toBeUndefined();
  });
});

describe('release files', () => {
  const open = async (release: FakeRelease): Promise<ReturnType<typeof createAiWorld>> => {
    const world = createAiWorld({ release });
    await world.as('sue').parts.ai.admin.acceptNotice();
    return world;
  };

  it('gives the template only after signature and every hash were checked', async () => {
    const release = await FakeRelease.create(list => { list.advisories = [{ id: 'A1', severity: 'high', title: '<b>Update</b>', text: 'x', affectedVersions: '1.0.0' }]; });
    const world = await open(release);
    const { admin } = world.as('sue').parts.ai;
    expect(release.requests).toHaveLength(0);
    const checked = await admin.checkRelease('install');
    expect(checked).toMatchObject({ version: '2.0.0', template: { metadata: { sample: 'azuredeploy.json' } }, templateUrl: 'https://releases.example.com/helpdesk/files/2.0.0/azuredeploy.json' });
    expect(checked.advisories[0].title).toBe('<b>Update</b>');
    expect((await admin.checkRelease('update')).templateUrl).toMatch(/azuredeploy\.update\.json$/);
    // The program code is compared too, before Azure loads it.
    expect(release.requests.filter(url => url.endsWith('released-package.zip'))).toHaveLength(2);
    expect(world.db.tables.aiConnection.setup).toMatchObject({ releaseSequence: 1, releaseIssuedAt: '2026-12-01T09:00:00Z' });
    expect(world.backend.tokenRequests).toHaveLength(0);
  });

  it('refuses a wrong signature, an unsigned list, a changed file, an older list and an unsupported version', async () => {
    const release = await FakeRelease.create();
    const world = await open(release);
    const { admin } = world.as('sue').parts.ai;
    // One character is different, the length is the same.
    release.setFile('files/2.0.0/azuredeploy.json', JSON.stringify({ contentVersion: '1.0.0.1', metadata: { sample: 'azuredeploy.json' }, resources: [] }));
    expect(await failure(admin.checkRelease('install'))).toBe('release_hash');
    release.setFile('files/2.0.0/azuredeploy.json', 'longer than before, much longer');
    expect(await failure(admin.checkRelease('install'))).toBe('release_hash');
    release.setFile('release.json', '{"formatVersion":1}');
    expect(await failure(admin.checkRelease('install'))).toBe('release_signature');
    release.setFile('release.json.sig', '');
    expect(await failure(admin.checkForUpdates())).toBe('release_signature');
    await release.publish(list => { list.sequence = 5; });
    await admin.checkForUpdates();
    await release.publish(list => { list.sequence = 4; });
    expect(await failure(admin.checkForUpdates())).toBe('release_older');
    await release.publish(list => { list.sequence = 6; list.current.contractVersion = '3.0'; });
    expect(await failure(admin.checkRelease('update'))).toBe('release_unsupported');
    await release.publish(list => { list.sequence = 7; list.current.baseUrl = 'http://releases.example.com/'; });
    expect(await failure(admin.checkRelease('install'))).toBe('release_format');
  });

  it('remembers a newer version of the app and forgets it after the update', async () => {
    const release = await FakeRelease.create(list => { list.appVersion = '1.0.1'; });
    const world = createAiWorld({ release, host: { appVersion: '1.0.0' } });
    const { admin } = world.as('sue').parts.ai;
    expect(await admin.getAppUpdate()).toBeUndefined();
    expect(release.requests).toHaveLength(0);
    // Without consent to AI and without a backend: the app itself also gets updates.
    await admin.checkForUpdates();
    expect(await admin.getAppUpdate()).toEqual({ installed: '1.0.0', available: '1.0.1' });
    expect((await world.as('sue').parts.ai.admin.getOverview()).appUpdate).toEqual({ installed: '1.0.0', available: '1.0.1' });
    expect(await failure(world.as('ana').parts.ai.admin.getAppUpdate())).toBe('site_owner_only');
    for (const appVersion of ['1.0.0', '<b>9</b>', undefined] as string[]) {
      await release.publish(list => { list.sequence = 2; list.appVersion = appVersion; });
      await admin.checkForUpdates();
      expect(await admin.getAppUpdate()).toBeUndefined();
    }
  });

  it('looks for a new version by itself only after a site owner switched it on, and once a week', async () => {
    const release = await FakeRelease.create(list => { list.appVersion = '9.0.0'; });
    const world = createAiWorld({ release });
    const housekeeping = (person: 'sue' | 'ana'): Promise<void> => world.as(person).parts.ai.runHousekeeping();
    await housekeeping('sue');
    expect(release.requests).toHaveLength(0);
    await world.as('sue').parts.ai.admin.setAutoCheck(true);
    await housekeeping('ana');
    expect(release.requests).toHaveLength(0);
    await housekeeping('sue');
    expect(release.requests).toHaveLength(2);
    expect((await world.as('sue').parts.ai.admin.getAppUpdate())?.available).toBe('9.0.0');
    await housekeeping('sue');
    expect(release.requests).toHaveLength(2);
    // A server that is down is asked once, not at every page.
    world.clock.addHours(8 * 24);
    release.setFile('release.json.sig', 'broken');
    await housekeeping('sue');
    await housekeeping('sue');
    expect(release.requests).toHaveLength(4);
    await world.as('sue').parts.ai.admin.setAutoCheck(false);
    world.clock.addHours(8 * 24);
    await housekeeping('sue');
    expect(release.requests).toHaveLength(4);
  });

  it('checks nothing while the package has no key', async () => {
    const world = createAiWorld();
    const { admin } = world.as('sue').parts.ai;
    await admin.acceptNotice();
    expect(admin.canCheckRelease).toBe(false);
    expect(await failure(admin.checkRelease('install'))).toBe('release_no_key');
  });
});

it('finds the page where the API request is approved', () => {
  expect(apiAccessUrl('https://contoso.sharepoint.com')).toBe('https://contoso-admin.sharepoint.com/_layouts/15/online/AdminHome.aspx#/webApiPermissionManagement');
});
