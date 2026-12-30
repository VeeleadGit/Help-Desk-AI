import type { AiError } from '../errors';
import { type FakeAzure, SUBSCRIPTION } from '../fake/FakeAzure';
import { FakeRelease } from '../fake/FakeRelease';
import { createAiWorld, type IAiWorld, type IAiWorldOptions, PLACE } from '../testing/aiWorld';
import type { AiAdminService, InstallProgress } from './AiAdminService';
import { AZURE_TIMES } from './AzureApi';
import { findWrongChoice, type IInstallChoices, type InstallStage, REGIONS } from './AzureInstaller';

const failure = (work: Promise<unknown>): Promise<string> => work.then(() => 'none', error => (error as AiError).problem ?? String(error));
const TIMES = { ...AZURE_TIMES };
beforeEach(() => { Object.assign(AZURE_TIMES, { firstPause: 1, poll: 1, registration: 1 }); });
afterEach(() => { Object.assign(AZURE_TIMES, TIMES); });
const REGION = REGIONS.eu[0].name;
const CHOICES: IInstallChoices = {
  subscriptionId: SUBSCRIPTION, resourceGroup: 'rg-helpdesk-ai', area: 'eu', region: REGION, monthlyQuestions: 1000, alertEmail: 'sue@contoso.com', monthlyBudget: 0, isLocked: true
};
const nothing = (): void => undefined;

/** A site after steps 1 and 2. */
async function prepare(options: IAiWorldOptions = {}): Promise<{ world: IAiWorld; azure: FakeAzure; admin: AiAdminService }> {
  const world = createAiWorld({ release: await FakeRelease.create(), ...options });
  const { admin } = world.as('sue').parts.ai;
  await admin.acceptNotice();
  return { world, azure: world.azure, admin };
}

describe('installation from the setup window', () => {
  it('starts the Bicep template and puts its result into the settings list, without a code to copy', async () => {
    const { world, azure, admin } = await prepare();
    expect(await admin.listSubscriptions()).toEqual([{ id: SUBSCRIPTION, name: 'IT Services' }]);
    const stages: InstallStage[] = [];
    await admin.install(CHOICES, stage => stages.push(stage));
    expect(stages).toEqual(['files', 'providers', 'group', 'check', 'start']);
    const changes = azure.requests.filter(({ method }) => method !== 'GET');
    expect(changes.map(({ method, url }) => `${method} ${new URL(url).pathname.replace(/^\/subscriptions\/[^/]+/, '').replace(/helpdesk-ai-\d{14}/, 'RUN')}`)).toEqual([
      'PUT /resourceGroups/rg-helpdesk-ai', 'POST /resourceGroups/rg-helpdesk-ai/providers/Microsoft.Resources/deployments/RUN/validate',
      'PUT /resourceGroups/rg-helpdesk-ai/providers/Microsoft.Resources/deployments/RUN'
    ]);
    // Exactly the checked template, and what the person chose.
    expect(changes[2].body).toMatchObject({ properties: { mode: 'Incremental', template: { metadata: { sample: 'azuredeploy.json' } }, parameters: {
      installationType: { value: 'New' }, location: { value: REGION }, modelLocation: { value: REGION }, processingScope: { value: 'DataZoneStandard' }, monthlyQuestionCeiling: { value: 1000 },
      alertEmail: { value: 'sue@contoso.com' }, monthlyBudget: { value: 0 }, protectFromDeletion: { value: true }, _artifactsLocation: { value: expect.stringContaining('/files/2.0.0/azuredeploy.json') }
    } } });
    expect(await admin.checkRun()).toBe('running');
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    azure.finish(azure.runs[0]);
    expect(await admin.checkRun()).toBe('done');
    expect(world.db.tables.aiConnection.connection).toMatchObject({ status: 'waiting', processingArea: 'eu', enteredBy: 'Sue Supervisor' });
    expect(world.db.tables.appSettings).toMatchObject({
      FunctionAppUrl: world.backend.endpoint, AskEndpoint: `${world.backend.endpoint}/api/ask`, ApiAppId: world.backend.appId, ResourceGroup: 'rg-helpdesk-ai', Region: REGION, BackendVersion: '2.0.0'
    });
    expect((await admin.getOverview()).setup.run).toBeUndefined();
    expect(JSON.stringify([world.db.tables.aiConnection, world.db.tables.appSettings])).not.toContain('token');
    // Nothing is given to users before the test.
    expect((await admin.getOverview()).info.status).toBe('waiting');
  });

  it('is followed until it is entered, also by another browser', async () => {
    const { world, azure, admin } = await prepare();
    expect(await admin.checkRun()).toBe('none');
    await admin.install(CHOICES, nothing);
    let looks = 0;
    azure.onLook = run => {
      looks++;
      if (looks === 2) { azure.finish(run); world.backend.failNext({ status: 503 }); }
    };
    const seen: InstallProgress[] = [];
    const other = world.as('sue').parts.ai.admin;
    expect(await other.followRun(progress => seen.push(progress), new AbortController().signal)).toBe(true);
    expect(seen).toEqual(['running', 'starting', 'done']);
  });

  it('stops looking when the window is closed, and when the backend never starts', async () => {
    const { world, azure, admin } = await prepare();
    await admin.install(CHOICES, nothing);
    AZURE_TIMES.poll = 60000;
    const abort = new AbortController();
    expect(await failure(admin.followRun(() => abort.abort(), abort.signal))).toBe('cancelled');
    azure.finish(azure.runs[0]);
    Object.assign(AZURE_TIMES, { poll: 1, backendStart: 0 });
    world.backend.failNext({ status: 503 });
    expect(await failure(admin.followRun(nothing, new AbortController().signal))).toBe('unreachable');
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    // The run is still known, so a later look finds it.
    expect(await admin.checkRun()).toBe('done');
  });

  it('shows the innermost message of a failed installation, and can start again in the same group', async () => {
    const { world, azure, admin } = await prepare();
    await admin.install(CHOICES, nothing);
    azure.fail(azure.runs[0], 'InsufficientQuota', 'This operation requires 50 new capacity.');
    expect(await admin.checkRun().catch(error => error)).toMatchObject({
      problem: 'azure_failed', backendCode: 'InsufficientQuota', detail: 'This operation requires 50 new capacity.', reference: '77777777-7777-4777-8777-777777777777'
    });
    world.clock.addHours(1);
    await admin.install(CHOICES, nothing);
    azure.finish(azure.runs[1]);
    expect(await admin.checkRun()).toBe('done');
  });

  it('registers services that the subscription does not know yet', async () => {
    const { azure, admin } = await prepare();
    azure.unregistered.add('Microsoft.CognitiveServices').add('Microsoft.Web');
    await admin.install(CHOICES, nothing);
    expect(azure.requests.filter(({ method, url }) => method === 'POST' && url.includes('/register?'))).toHaveLength(2);
    expect(azure.unregistered.size).toBe(0);
  });

  it('starts nothing in a group with other resources, and says what Azure refuses', async () => {
    const { azure, admin } = await prepare();
    azure.groups.set(`${SUBSCRIPTION}/rg-helpdesk-ai`, [{}, { product: 'something-else' }]);
    expect(await admin.install(CHOICES, nothing).catch(error => error)).toMatchObject({ problem: 'azure_group_used', detail: 'rg-helpdesk-ai' });
    azure.groups.clear();
    azure.refusals.push({ code: 'RequestDisallowedByPolicy', message: 'Resource was disallowed by policy.' });
    expect(await admin.install(CHOICES, nothing).catch(error => error)).toMatchObject({ problem: 'azure_refused', backendCode: 'RequestDisallowedByPolicy', detail: 'Resource was disallowed by policy.' });
    expect(azure.runs).toHaveLength(0);
    // Nothing runs, so nothing is followed.
    expect((await admin.getOverview()).setup.run).toBeUndefined();
  });

  it('sends nothing to Azure when a file was changed or the package has no key', async () => {
    const release = await FakeRelease.create();
    release.setFile('files/2.0.0/released-package.zip', 'changed');
    const { azure, admin } = await prepare({ release });
    expect(await failure(admin.install(CHOICES, nothing))).toBe('release_hash');
    const without = await prepare({ release: undefined });
    expect(await failure(without.admin.install(CHOICES, nothing))).toBe('release_no_key');
    expect([...azure.requests, ...without.azure.requests]).toHaveLength(0);
  });

  it.each([
    [{ subscriptionId: 'x' }, 'subscriptionId'], [{ resourceGroup: 'a/b' }, 'resourceGroup'], [{ resourceGroup: '' }, 'resourceGroup'], [{ area: undefined }, 'area'], [{ region: 'northpole' }, 'region'],
    [{ area: 'us' }, 'region'], [{ monthlyQuestions: 1.5 }, 'monthlyQuestions'], [{ monthlyQuestions: undefined }, 'monthlyQuestions'], [{ monthlyBudget: -1 }, 'monthlyBudget'],
    [{ alertEmail: 'nobody' }, 'alertEmail'], [{ alertEmail: '', monthlyBudget: 10 }, 'alertEmail'], [{ alertEmail: '' }, undefined], [{}, undefined]
  ])('checks the form before anything is sent: %j', (change, expected) => {
    expect(findWrongChoice({ ...CHOICES, ...change } as IInstallChoices)).toBe(expected);
  });
});

describe('change of an installation', () => {
  it('installs new program code, and is finished when the new version answers', async () => {
    const release = await FakeRelease.create(list => { list.current.backendVersion = '2.1.0'; });
    const { world, azure, admin } = await prepare({ release, connected: 'everyone' });
    await admin.changeInstallation('update', nothing);
    expect(azure.requests[azure.requests.length - 1].body).toMatchObject({ properties: { template: { metadata: { sample: 'azuredeploy.update.json' } } } });
    azure.finish(azure.runs[0]);
    expect(await admin.checkRun()).toBe('starting');
    world.backend.health = { ...world.backend.health, backend_version: '2.1.0' };
    expect(await admin.checkRun()).toBe('done');
    // Users notice nothing.
    expect(world.db.tables.aiConnection).toMatchObject({ connection: { status: 'connected', code: { backend: '2.1.0' } }, state: { state: 'everyone' }, setup: { run: undefined } });
    expect(world.db.tables.appSettings.BackendVersion).toBe('2.1.0');
  });

  it('adds the person as AI administrator without changing the choices of the first installation', async () => {
    const { azure, admin } = await prepare({ connected: 'admins' });
    await admin.changeInstallation('administrator', nothing);
    const { parameters } = azure.requests[azure.requests.length - 1].body?.properties as { parameters: Record<string, unknown> };
    expect(parameters).toMatchObject({ installationType: { value: 'Update' } });
    expect(Object.keys(parameters)).not.toEqual(expect.arrayContaining(['monthlyQuestionCeiling']));
    azure.finish(azure.runs[0]);
    expect(await admin.checkRun()).toBe('done');
  });
});

describe('installation that exists already', () => {
  it('takes the newest run of this site and ignores the runs of others', async () => {
    const { world, azure, admin } = await prepare();
    azure.finish(azure.start({ siteId: PLACE.siteId.replace(/1/g, '9') }, 'rg-other-site'));
    expect(await admin.findInstallation()).toBe('none');
    azure.finish(azure.start({}, 'rg-first'));
    world.clock.addHours(1);
    azure.finish(azure.start({}, 'rg-second'));
    expect(await admin.findInstallation()).toBe('done');
    expect(world.db.tables.appSettings.ResourceGroup).toBe('rg-second');
  });

  it('takes an installation from the direct link, which names the SharePoint and no site', async () => {
    const NONE = '00000000-0000-0000-0000-000000000000';
    const forAll = (host: string): { siteId: string; libraryId: string } => ({ siteId: `${host},${NONE},${NONE}`, libraryId: NONE });
    const { world, azure, admin } = await prepare();
    azure.finish(azure.start(forAll('fabrikam.sharepoint.com'), 'rg-other-company'));
    expect(await admin.findInstallation()).toBe('none');
    const own = forAll(PLACE.siteId.split(',')[0]);
    azure.finish(azure.start(own, 'rg-direct'), world.backend.createConnectionCode({ ...own, resourceGroup: 'rg-direct' }));
    expect(await admin.findInstallation()).toBe('done');
    // The settings name this site, so the check at every page load stays as strict as before.
    expect(world.db.tables.aiConnection.connection).toMatchObject({ code: { siteId: PLACE.siteId, libraryId: PLACE.libraryId } });
  });

});

describe('protection', () => {
  it.each([
    ['another resource group', (world: IAiWorld) => world.azure.finish(world.azure.start(), world.backend.createConnectionCode({ resourceGroup: 'rg-elsewhere' })), 'azure_result'],
    ['another subscription', (world: IAiWorld) => world.azure.finish(world.azure.start(), world.backend.createConnectionCode({ subscriptionId: '88888888-8888-4888-8888-888888888888' })), 'azure_result'],
    ['an address that is not the function app', (world: IAiWorld) => { world.azure.finish(world.azure.start()); world.azure.hostName = 'func-other.azurewebsites.net'; }, 'azure_result'],
    ['a foreign address', (world: IAiWorld) => world.azure.finish(world.azure.start(), world.backend.createConnectionCode({ endpoint: 'https://evil.example.com' })), 'code_address'],
    ['another app registration', (world: IAiWorld) => world.azure.finish(world.azure.start(), world.backend.createConnectionCode({ appId: '99999999-9999-4999-8999-999999999999' })), 'code_app']
  ])('refuses a result with %s and calls no backend', async (_name, change, expected) => {
    const { world, admin } = await prepare();
    change(world);
    expect(await failure(admin.findInstallation())).toBe(expected);
    expect(world.backend.requests).toHaveLength(0);
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    expect(world.db.tables.appSettings.FunctionAppUrl ?? '').toBe('');
  });

  it('finds nothing when the function app was deleted', async () => {
    const { azure, admin } = await prepare();
    azure.finish(azure.start());
    azure.hostName = undefined;
    expect(await admin.findInstallation()).toBe('none');
  });

  it('is closed to everybody who is not site owner, before Azure is asked', async () => {
    const { world, azure } = await prepare();
    for (const person of ['rita', 'ana'] as const) {
      expect(await failure(world.as(person).parts.ai.admin.findInstallation())).toBe('site_owner_only');
      expect(await failure(world.as(person).parts.ai.admin.install(CHOICES, nothing))).toBe('site_owner_only');
    }
    expect(azure.requests).toHaveLength(0);
  });
});

describe('when Azure does not help', () => {
  it('says that the role is missing, and forgets the start', async () => {
    const { azure, admin } = await prepare();
    let calls = 0;
    const seen = azure.requests.push.bind(azure.requests);
    azure.requests.push = (...items) => {
      calls++;
      if (items[0].method === 'PUT') { azure.failures.push(403); }
      return seen(...items);
    };
    expect(await failure(admin.install(CHOICES, nothing))).toBe('azure_no_role');
    expect(calls).toBeGreaterThan(1);
    expect((await admin.getOverview()).setup.run).toBeUndefined();
  });

  it('names a missing approval and a missing role', async () => {
    const { azure, admin } = await prepare();
    azure.tokenErrors.push(new Error('AADSTS65001: not consented'), new Error('AADSTS500011: not found'));
    expect(await failure(admin.findInstallation())).toBe('azure_not_approved');
    expect(await failure(admin.findInstallation())).toBe('azure_not_approved');
    azure.failures.push(403);
    expect(await failure(admin.findInstallation())).toBe('azure_no_access');
    azure.subscriptions = [];
    expect(await failure(admin.findInstallation())).toBe('azure_no_access');
  });

  it('repeats a read four times at most, and only for a temporary problem', async () => {
    const { azure, admin } = await prepare();
    azure.failures.push(429, 503, 500, 504);
    expect(await admin.findInstallation()).toBe('none');
    azure.requests.length = 0;
    azure.failures.push(503, 503, 503, 503, 503);
    expect(await failure(admin.findInstallation())).toBe('azure_unavailable');
    expect(azure.requests).toHaveLength(5);
    azure.requests.length = 0;
    azure.failures.push(400);
    expect(await failure(admin.findInstallation())).toBe('azure_unavailable');
    expect(azure.requests).toHaveLength(1);
  });

  it('is not finished while the settings list cannot be written, and keeps the old values', async () => {
    const { world, azure } = await prepare();
    const session = world.as('sue');
    azure.finish(azure.start());
    world.db.tables.appSettings.FunctionAppUrl = 'https://old.azurewebsites.net';
    const { appSettings } = session.data;
    const write = appSettings.write;
    let calls = 0;
    // The first write stops half way; the second one puts the old values back.
    appSettings.write = async values => {
      calls++;
      await write(calls === 1 ? { FunctionAppUrl: values.FunctionAppUrl } : values);
      if (calls === 1) {
        throw new Error('SharePoint stopped');
      }
    };
    expect(await failure(session.parts.ai.admin.findInstallation())).toBe('settings_not_saved');
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    expect(world.db.tables.appSettings.FunctionAppUrl).toBe('https://old.azurewebsites.net');
    expect(calls).toBe(2);
    expect(await session.parts.ai.admin.findInstallation()).toBe('done');
    expect(world.db.tables.appSettings.FunctionAppUrl).toBe(world.backend.endpoint);
  });
});
