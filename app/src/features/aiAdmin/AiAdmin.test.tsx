import { cleanup, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import * as React from 'react';
import { NOTICE_VERSION } from '../../ai/admin/AiAdminService';
import { AZURE_TIMES } from '../../ai/admin/AzureApi';
import { REGIONS } from '../../ai/admin/AzureInstaller';
import type { AiProblem } from '../../ai/errors';
import { FakeRelease } from '../../ai/fake/FakeRelease';
import { createAiWorld, type IAiWorld, type IAiWorldOptions } from '../../ai/testing/aiWorld';
import { aiAdminStrings as strings, format } from '../../loc';
import { product } from '../../product';
import { matchRoute } from '../../shell/routing';
import { renderScreen } from '../../testing/renderScreen';
import AiAdminScreen from './AiAdminScreen';
import { AppUpdateNotice } from './AppUpdateNotice';
import { problemText, problemTexts } from './problemText';
import { aiAdminRoutes } from './routes';
import { chooseOption } from '../../testing/chooseOption';

expect.extend(toHaveNoViolations);
// Many screens run at the same time in the whole test suite.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(30000);
type User = ReturnType<typeof userEvent.setup>;

/** `query`: the open tab, or `setup` for the window with the four steps. */
async function open(options: IAiWorldOptions = {}, prepare?: (world: IAiWorld) => void, query?: Record<string, string>): Promise<{ world: IAiWorld; user: User }> {
  const world = createAiWorld(options);
  prepare?.(world);
  const user = userEvent.setup();
  await renderScreen(<AiAdminScreen />, { role: 'supervisor', world, path: '/ai', query });
  await screen.findByRole('tab', { name: strings.tabAssistant, hidden: true });
  return { world, user };
}
const SETUP = { setup: '1' };
const click = async (user: User, name: string | RegExp): Promise<void> => user.click(await screen.findByRole('button', { name }));
const DONE = { by: 'Sue', at: '2026-12-01T08:00:00Z' };
/** Steps 1 and 2 are finished. */
const approved = (item: IAiWorld): void => { Object.assign(item.db.tables.aiConnection, { consent: { version: NOTICE_VERSION, ...DONE }, setup: { approved: DONE } }); };
beforeEach(() => { Object.assign(AZURE_TIMES, { firstPause: 1, poll: 20, registration: 1 }); });

async function fillForm(user: User): Promise<void> {
  // One subscription is chosen by itself.
  await waitFor(() => expect(screen.getByRole('combobox', { name: new RegExp(strings.fSubscription) })).toHaveTextContent('IT Services'));
  await user.click(screen.getByRole('combobox', { name: new RegExp(strings.areaLabel) }));
  await chooseOption(strings.area_eu);
  await user.click(screen.getByRole('combobox', { name: new RegExp(strings.fRegion) }));
  await chooseOption(REGIONS.eu[0].label);
}

describe('access', () => {
  it('has a menu entry and a page only for supervisors who are site owners', () => {
    const visible = (isSiteOwner: boolean): typeof aiAdminRoutes => aiAdminRoutes.filter(route => route.isVisible?.({ isSiteOwner }));
    expect(matchRoute(visible(true), 'supervisor', '/ai')).toBeDefined();
    expect(matchRoute(visible(false), 'supervisor', '/ai')).toBeUndefined();
    expect(matchRoute(visible(true), 'agent', '/ai')).toBeUndefined();
    expect(matchRoute(visible(true), 'requester', '/ai')).toBeUndefined();
  });

  it('shows nothing but a clear message if the page opens anyway', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    world.db.tables.people.filter(person => person.email === 'sue@contoso.com').forEach(person => { person.isSiteOwner = false; });
    await renderScreen(<AiAdminScreen />, { role: 'supervisor', world, path: '/ai' });
    expect(await screen.findByText(strings.p_site_owner_only)).toBeInTheDocument();
    expect(screen.queryByText(strings.statusTitle)).not.toBeInTheDocument();
    expect(world.backend.requests).toHaveLength(0);
  });
});

describe('journey', () => {
  it('shows cost, data and rights before anything else', async () => {
    const release = await FakeRelease.create();
    const { world, user } = await open({ release }, undefined, SETUP);
    [strings.s1Cost1, strings.s1Data3, strings.s1Data4, strings.s1Tenant].forEach(text => expect(screen.getByText(text)).toBeInTheDocument());
    // Message bars add their text a moment later, for screen readers.
    expect(await screen.findByText(format(strings.s1FewArticles, 10))).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: new RegExp(`^${strings.s3Title}`) })).not.toBeInTheDocument();
    const accept = screen.getByRole('button', { name: strings.s1AcceptButton });
    expect(accept).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: strings.s1Accept }));
    await user.click(accept);
    // The window goes on to the next step by itself.
    expect(await screen.findByRole('region', { name: new RegExp(`^${strings.s2Title}`) })).toBeInTheDocument();
    expect(world.db.tables.aiConnection.consent).toMatchObject({ by: 'Sue Supervisor', version: NOTICE_VERSION });
    expect([...release.requests, ...world.azure.requests, ...world.backend.requests]).toHaveLength(0);
  });

  it('goes from the approval to a saved connection, and nobody copies a code', async () => {
    const release = await FakeRelease.create();
    const { world, user } = await open({ release }, item => { item.db.tables.aiConnection.consent = { version: NOTICE_VERSION, ...DONE }; }, SETUP);
    // Step 2
    world.backend.tokenErrors.push(new Error('AADSTS65001'));
    await click(user, strings.s2Check);
    expect(await screen.findByText(strings.s2Missing)).toBeInTheDocument();
    expect(screen.getByText(strings.s2Approved)).toBeInTheDocument();
    expect(world.azure.requests).toHaveLength(0);
    await click(user, strings.s2Check);
    // Step 3: a wrong value sends nothing.
    await click(user, strings.s3Create);
    expect(await screen.findByText(strings.wrong_area)).toBeInTheDocument();
    expect(release.requests).toHaveLength(0);
    await fillForm(user);
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations();
    let looks = 0;
    world.azure.onLook = run => { looks++; if (looks === 3) { world.azure.finish(run); } };
    await click(user, strings.s3Create);
    expect(await screen.findByText(strings.progressRunning)).toBeInTheDocument();
    // Step 4 opens by itself when Azure is finished.
    expect(await screen.findByRole('region', { name: new RegExp(`^${strings.s4Title}`) })).toBeInTheDocument();
    expect(world.db.tables.appSettings).toMatchObject({ FunctionAppUrl: world.backend.endpoint, Region: REGIONS.eu[0].name });
    expect(document.body.innerHTML).not.toMatch(/HD(IN|AI)1\./);
    world.backend.faults.chat_model = { result: 'failed', code: 'role_assignment_missing', fix_owner: 'azure_admin' };
    await click(user, strings.testButton);
    expect(await screen.findByText(strings.overall_failed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.testSave })).toBeDisabled();
    delete world.backend.faults.chat_model;
    await click(user, strings.testButton);
    await waitFor(() => expect(screen.getByRole('button', { name: strings.testSave })).toBeEnabled());
    await click(user, strings.testSave);
    expect(await screen.findByText(strings.statusTitle)).toBeInTheDocument();
    expect(world.db.tables.aiConnection.connection).toMatchObject({ status: 'connected', processingArea: 'eu', savedBy: 'Sue Supervisor' });
    expect(world.db.tables.aiConnection.state).toMatchObject({ state: 'off' });
  }, 60000);

  it('says that nothing can be installed while the package has no signing key', async () => {
    await open({}, approved, SETUP);
    expect((await screen.findAllByText(strings.noReleaseKey)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: strings.s3Create })).toBeDisabled();
  });

  it('says that a package without the app of the publisher cannot be used for AI', async () => {
    await open({}, item => { item.db.tables.aiConnection.consent = { version: NOTICE_VERSION, ...DONE }; product.apiAppId = null; }, SETUP);
    expect(await screen.findByText(strings.p_app_id_missing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.s2Check })).toBeDisabled();
  });
});

describe('installation in Azure', () => {
  it('goes on when the window is opened again', async () => {
    const release = await FakeRelease.create();
    const { world, user } = await open({ release }, approved, SETUP);
    await fillForm(user);
    await click(user, strings.s3Create);
    expect(await screen.findByText(strings.progressRunning)).toBeInTheDocument();
    cleanup();
    await renderScreen(<AiAdminScreen />, { role: 'supervisor', world, path: '/ai', query: SETUP });
    expect(await screen.findByText(strings.progressRunning)).toBeInTheDocument();
    // No second installation next to the first one.
    expect(screen.queryByRole('button', { name: strings.s3Create })).not.toBeInTheDocument();
    world.azure.finish(world.azure.runs[0]);
    expect(await screen.findByRole('region', { name: new RegExp(`^${strings.s4Title}`) })).toBeInTheDocument();
    expect(world.azure.runs).toHaveLength(1);
  });

  it('shows the message of Azure and offers the form again', async () => {
    const release = await FakeRelease.create();
    const { world, user } = await open({ release }, approved, SETUP);
    await fillForm(user);
    await click(user, strings.s3Create);
    await screen.findByText(strings.progressRunning);
    world.azure.fail(world.azure.runs[0], 'InsufficientQuota', 'Not enough capacity.');
    expect(await screen.findByText(/Not enough capacity\. InsufficientQuota/)).toBeInTheDocument();
    // The form reads the subscriptions again.
    await waitFor(() => expect(screen.getByRole('button', { name: strings.s3Create })).toBeEnabled());
  });

  it('uses an installation that exists, only after a click', async () => {
    const { world, user } = await open({ release: await FakeRelease.create() }, approved, SETUP);
    await click(user, strings.s3Find);
    expect(await screen.findByText(strings.s3NotFound)).toBeInTheDocument();
    world.azure.finish(world.azure.start());
    await click(user, strings.s3Find);
    expect(await screen.findByRole('region', { name: new RegExp(`^${strings.s4Title}`) })).toBeInTheDocument();
    expect(world.db.tables.aiConnection.connection).toMatchObject({ status: 'waiting', processingArea: 'eu' });
  });

  it('says that the Azure request is not approved', async () => {
    await open({ release: await FakeRelease.create() }, item => { approved(item); item.azure.tokenErrors.push(new Error('AADSTS65001')); }, SETUP);
    expect(await screen.findByText(new RegExp(strings.p_azure_not_approved.slice(0, 40)))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.s3Create })).toBeDisabled();
  });
});

describe('test of the connection', () => {
  it.each([
    ['sign_in', 'role_assignment_missing', 'azure_admin'], ['chat_model', 'model_quota', 'azure_admin'], ['storage', 'a_new_code', 'azure_admin']
  ] as const)('names cause and person for %s: %s', async (part, code, owner) => {
    const { user } = await open({ connected: 'off' }, world => { world.backend.faults[part] = { result: 'failed', code: code as never, fix_owner: owner }; }, { tab: 'azure' });
    await click(user, strings.testButton);
    const row = await screen.findByRole('row', { name: new RegExp(strings[`part_${part}`]) });
    const all = strings as Record<string, string | undefined>;
    expect(row).toHaveTextContent(all[`t_${code}`] ?? strings.t_unknown);
    expect(row).toHaveTextContent(strings[`owner_${owner}`]);
    expect(row).toHaveTextContent(code);
    expect(row).toHaveTextContent(strings.result_failed);
  });

  it('offers to add the person as AI administrator', async () => {
    const { world, user } = await open({ connected: 'off', release: await FakeRelease.create() }, undefined, { tab: 'azure' });
    world.backend.failNext({ status: 200, body: {
      overall: 'ok', request_id: 'r', backend_version: '2.0.0', contract_version: '2.0', tested_at: '2026-12-01T09:00:00Z', caller_is_admin: false, parts: [{ part: 'sign_in', required: true, result: 'ok', code: 'ok' }]
    } });
    await click(user, strings.testButton);
    expect(await screen.findByText(strings.testNotAdmin)).toBeInTheDocument();
    world.azure.onLook = run => world.azure.finish(run);
    await click(user, strings.makeAdmin);
    await waitFor(() => expect(world.azure.runs).toHaveLength(1));
    await waitFor(() => expect(world.db.tables.aiConnection.setup).toMatchObject({ run: undefined }));
  });
});

describe('connected', () => {
  it('is accessible and calls Azure only after a click', async () => {
    const { world } = await open({ connected: 'admins' });
    expect(world.backend.requests).toHaveLength(0);
    expect(world.backend.tokenRequests).toHaveLength(0);
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });

  it('switches AI on in the backend', async () => {
    const { world, user } = await open({ connected: 'off' });
    await user.click(screen.getByRole('radio', { name: new RegExp(`^${strings.state_everyone}`) }));
    await user.click(within(screen.getByRole('region', { name: strings.stateTitle })).getByRole('button', { name: strings.stateApply }));
    await waitFor(() => expect(world.backend.settings.state).toBe('everyone'));
    await waitFor(() => expect(world.db.tables.aiConnection.state).toMatchObject({ state: 'everyone' }));
  });

  it('shows usage and changes the limits within the ceiling', async () => {
    const { world, user } = await open({ connected: 'everyone' }, item => { item.backend.settings.monthly_questions_used = 850; });
    await click(user, strings.usageRead);
    expect(await screen.findByText(strings.usageHigh)).toBeInTheDocument();
    const field = screen.getByRole('spinbutton', { name: strings.usageMonthly });
    await user.clear(field);
    await user.type(field, '2001');
    expect(screen.getByText(format(strings.usageInvalid, 0, '2,000'))).toBeInTheDocument();
    const apply = within(screen.getByRole('region', { name: strings.usageTitle })).getByRole('button', { name: strings.stateApply });
    expect(apply).toBeDisabled();
    await user.clear(field);
    await user.type(field, '1500');
    await user.click(apply);
    await waitFor(() => expect(world.backend.settings.monthly_question_limit).toBe(1500));
  });

  it('tells an owner without the role what is missing', async () => {
    const { world, user } = await open({ connected: 'off' });
    world.backend.failNext({ status: 403, body: { code: 'role_missing', request_id: 'r-1' } });
    await click(user, strings.usageRead);
    expect(await screen.findByText(new RegExp(strings.p_admin_role_missing.replace(/[".]/g, '.')))).toHaveTextContent('r-1');
  });

  it('checks for updates after a click and shows security notices as text', async () => {
    const release = await FakeRelease.create(list => {
      list.current.backendVersion = '2.1.0';
      list.advisories = [{ id: 'A', severity: 'high', title: '<img src=x>', text: 'Install it.', affectedVersions: '1.0.0' }];
    });
    const { world, user } = await open({ connected: 'off', release }, undefined, { tab: 'azure' });
    expect(release.requests).toHaveLength(0);
    await click(user, strings.updateCheck);
    expect(await screen.findByText(format(strings.updateNotice, 'high', '<img src=x>'))).toBeInTheDocument();
    // Only the click installs, and the page says when the new version runs.
    expect(world.azure.requests).toHaveLength(0);
    world.azure.onLook = run => { world.azure.finish(run); world.backend.health = { ...world.backend.health, backend_version: '2.1.0' }; };
    await click(user, format(strings.updateInstall, '2.1.0'));
    await waitFor(() => expect(world.db.tables.appSettings.BackendVersion).toBe('2.1.0'));
    expect(world.azure.runs).toHaveLength(1);
  });

  it('shows a newer version of the app, also without AI, and on the dashboard of site owners only', async () => {
    const release = await FakeRelease.create(list => { list.appVersion = '99.0.0'; });
    const { world, user } = await open({ release }, undefined, { tab: 'azure' });
    expect(screen.getByText(new RegExp(strings.updateNever))).toBeInTheDocument();
    await click(user, strings.updateCheck);
    expect(await screen.findByText(/Version 99\.0\.0 of this app is available/)).toBeInTheDocument();
    expect(screen.queryByText(/AI backend: Version/)).not.toBeInTheDocument();
    const auto = screen.getByRole('switch', { name: strings.updateAuto });
    expect(auto).not.toBeChecked();
    await user.click(auto);
    await waitFor(() => expect(world.db.tables.aiConnection.setup).toMatchObject({ releaseAutoCheck: true }));
    cleanup();
    await renderScreen(<AppUpdateNotice />, { role: 'supervisor', world, path: '/dashboard' });
    expect(await screen.findByRole('link', { name: strings.updateAppLink })).toHaveAttribute('href', '#/supervisor/ai');
    cleanup();
    await renderScreen(<AppUpdateNotice />, { role: 'agent', person: 'ana', world, path: '/dashboard' });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('links to the cost estimate of the publisher, or says that there is none', async () => {
    await open({}, undefined, SETUP);
    expect(await screen.findByText(new RegExp(strings.s1NoEstimate))).toBeInTheDocument();
    cleanup();
    product.costEstimateUrl = 'https://publisher.example/azure-cost';
    try {
      await open({}, undefined, SETUP);
      expect(await screen.findByRole('link', { name: new RegExp(`^${strings.s1EstimateLink}`) })).toHaveAttribute('href', product.costEstimateUrl);
      expect(screen.queryByText(new RegExp(strings.s1NoEstimate))).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: new RegExp(`^${strings.s1Calculator}`) })).toBeInTheDocument();
    } finally {
      product.costEstimateUrl = null;
    }
  });

  it('names subscription, group and cost before it disconnects, and says when the backend was not reached', async () => {
    const { world, user } = await open({ connected: 'everyone' }, undefined, { tab: 'data' });
    world.backend.failNext({ status: 503 });
    await click(user, strings.disconnectButton);
    const dialog = await screen.findByRole('dialog', { name: strings.disconnectDialogTitle });
    expect(await within(dialog).findByText(format(strings.disconnectCost, 'rg-helpdesk-ai', '66666666-6666-4666-8666-666666666666'))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: strings.disconnectButton }));
    expect(await screen.findByText(format(strings.disconnectNotReached, world.backend.endpoint))).toBeInTheDocument();
    expect(world.db.tables.aiConnection.connection).toBeUndefined();
    // What still costs money stays on the page.
    expect(screen.getByText(new RegExp('keep costing money'))).toBeInTheDocument();
  });

  it('refuses a changed address and says so', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    (world.db.tables.aiConnection.connection as { code: { endpoint: string } }).code.endpoint = `https://evil.example/'; rm`;
    await renderScreen(<AiAdminScreen />, { role: 'supervisor', world, path: '/ai' });
    expect(await screen.findByText(strings.invalidTitle)).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(strings.p_code_address.replace(/[.]/g, '\\.')))).toBeInTheDocument();
    expect(world.backend.requests).toHaveLength(0);
  });

  it('switches question storage with a changed notice, and shows the last clean-up', async () => {
    const { world, user } = await open({ connected: 'everyone' }, undefined, { tab: 'data' });
    expect(await screen.findByText(strings.storageNoRun)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: new RegExp(strings.storageStore) }));
    await click(user, 'Save');
    await waitFor(() => expect(world.db.tables.settings.aibot_settings).toMatchObject({ storeQuestions: true, storeQuestionsDays: 30 }));
  });
});

it('has a text for every problem', () => {
  const all: AiProblem[] = [
    'code_empty', 'code_address', 'unreachable', 'token_failed', 'busy', 'not_connected', 'release_no_key', 'release_unsupported', 'cancelled', 'notice_missing'
  ];
  all.forEach(problem => expect(problemText(problem)).toBeTruthy());
  expect(Object.keys(problemTexts()).length).toBeGreaterThan(45);
});
