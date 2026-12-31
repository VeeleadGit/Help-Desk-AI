import { act, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { ConfirmProvider, MessagesProvider } from '../../components';
import { LIST } from '../../data/sharepoint/listNames';
import { OWNER, SUPERVISOR, World } from '../../data/sharepoint/testing/world';
import { AppError } from '../../domain';
import { getRegisteredStrings, setupStrings as strings } from '../../loc';
import type { ISetupFinding, ISetupProgress, ISetupResult } from '../../provisioning/contracts';
import type { SetupState } from '../../services/contracts';
import { HelpdeskApp } from '../../shell/HelpdeskApp';
import { chooseOption } from '../../testing/chooseOption';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import FirstRun from './FirstRun';
import HealthScreen from './HealthScreen';
import { setupRoutes } from './routes';
import { adviceFor, describeFinding, isSecurityFinding, sortFindings, stepText } from './texts';

// Other suites run at the same time; the default of one second is then too short.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(60000);

const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
const addPerson = async (field: string, name: string): Promise<void> => {
  await userEvent.type(screen.getByRole('combobox', { name: new RegExp(`^${field}`) }), name.slice(0, 4));
  await chooseOption(new RegExp(name));
};

const openWindow = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: 'Start setup' }));
  await screen.findByRole('table');
};
const chooseEmployees = async (option: string): Promise<void> => {
  await userEvent.click(screen.getByRole('combobox', { name: /^Employees(?! who)/ }));
  await chooseOption(option);
};

/** First run on the simulated SharePoint, with the real provisioning. */
function openFirstRun(world: World, state: SetupState = 'missing'): { onDone: jest.Mock; container: HTMLElement } {
  const { provisioner, services } = world.as(OWNER);
  const onDone = jest.fn();
  const { container } = render(
    <ConfirmProvider><MessagesProvider><FirstRun provisioner={provisioner} services={services('requester')} state={state} onDone={onDone} /></MessagesProvider></ConfirmProvider>
  );
  return { onDone, container };
}

describe('first run on a simulated SharePoint', () => {
  it('welcomes, shows what will be created, asks for the people, creates everything and opens the helpdesk', async () => {
    const world = new World();
    const { onDone, container } = openFirstRun(world);
    expect(await screen.findByRole('heading', { level: 1, name: /^Welcome to / })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    await openWindow();
    const plan = screen.getByRole('table');
    expect(within(plan).getAllByText('Missing')).toHaveLength(23);
    expect(within(plan).getByRole('row', { name: /^Tickets\s*HD_Tickets List with \d+ columns Missing$/ })).toBeInTheDocument();
    expect(within(plan).getByRole('row', { name: /^HD-Supervisors .* Missing$/ })).toBeInTheDocument();
    expect(screen.getByText('23 of 23 items will be created or completed. Existing lists, entries and settings are kept.')).toBeInTheDocument();
    expect((await axe(screen.getByRole('dialog'))).violations).toEqual([]);

    await userEvent.click(button('Set up application'));
    expect(await screen.findByText('Select who can create tickets.')).toBeInTheDocument();
    expect(world.server.lists).toHaveLength(0);

    await chooseEmployees('All users in the organization');
    expect(screen.getByText(/will have read access to pages and files on this site/)).toBeInTheDocument();
    await addPerson('Supervisors', 'Sam Supervisor');
    await userEvent.click(button('Set up application'));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(button('Close')).toBeDisabled();
    expect(await screen.findByText(/Setup completed/, undefined, { timeout: 40000 })).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByText('Ready')).toHaveLength(23);
    expect(await world.as(OWNER).provisioner.getState()).toBe('ready');
    expect((await world.as(SUPERVISOR).data.identity.getCurrentUser()).roles).toContain('supervisor');
    await userEvent.click(button('Open helpdesk'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('adds chosen employees when not everybody may create tickets', async () => {
    const world = new World();
    openFirstRun(world);
    await openWindow();
    await chooseEmployees('Selected users only');
    await addPerson('Employees who may create tickets', 'Sam Supervisor');
    await userEvent.click(button('Set up application'));
    expect(await screen.findByText(/Setup completed/, undefined, { timeout: 40000 })).toBeInTheDocument();
    expect((await world.as(SUPERVISOR).data.identity.getCurrentUser()).roles).toEqual(['requester']);
  });

  it('names a refused step with advice, keeps the answers and finishes on the second try', async () => {
    const world = new World();
    world.server.intercept = (method, path) => (method === 'POST' && /roledefinitions/i.test(path) && !/assignments/i.test(path) ? { status: 403 } : undefined);
    openFirstRun(world);
    await openWindow();
    await chooseEmployees('Selected users only');
    await userEvent.click(button('Set up application'));
    expect(await screen.findByText(/setup steps? failed/, undefined, { timeout: 40000 })).toBeInTheDocument();
    const step = screen.getAllByText('Permission levels').map(item => item.closest('li')).find(Boolean) as HTMLElement;
    expect(step).toHaveTextContent('Ask an owner of the top site to run setup');
    expect(screen.getAllByText('Failed').length).toBeGreaterThan(0);
    expect(await world.as(OWNER).provisioner.getState()).toBe('incomplete');
    expect(screen.getByRole('combobox', { name: /^Employees(?! who)/ })).toHaveTextContent('Selected users only');
    world.server.intercept = undefined;
    await userEvent.click(button('Try again'));
    expect(await screen.findByText(/Setup completed/, undefined, { timeout: 40000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open SharePoint groups' })).toBeInTheDocument();
  });

  it('stops at the lists of another helpdesk and offers no start', async () => {
    const world = new World();
    await world.as(OWNER).site.web.lists.add('HD_Tickets', 'Tickets', 100);
    openFirstRun(world, 'incomplete');
    await userEvent.click(await screen.findByRole('button', { name: 'Start setup' }));
    expect(await screen.findByText(/were not created by this app: HD_Tickets/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set up application' })).not.toBeInTheDocument();
  });

  it('does not open an existing helpdesk for more people when it repairs a missing list', async () => {
    const world = new World();
    await world.setUp({ requesters: 'named' });
    world.server.lists.splice(world.server.lists.indexOf(world.server.list(LIST.agents)), 1);
    openFirstRun(world, 'incomplete');
    await openWindow();
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Employees(?! who)/ })).toHaveTextContent('Keep current assignment'));
    expect(within(screen.getByRole('table')).getByRole('row', { name: /^Agents\s*HD_Agents .* Missing$/ })).toBeInTheDocument();
    expect(screen.getByText(/^\d of 23 items will be created or completed/)).toBeInTheDocument();
  });

  it('adds people later without touching the lists, and only for a site owner', async () => {
    const world = new World();
    await world.setUp({ agents: [], supervisors: [] });
    const position = world.server.requests.length;
    const sam = { id: 0, name: 'Sam Supervisor', email: SUPERVISOR };
    await world.as(OWNER).provisioner.addPeople({ requesters: 'named', supervisors: [], agents: [sam] });
    const { roles } = await world.as(SUPERVISOR).data.identity.getCurrentUser();
    expect(roles).toContain('agent');
    expect(roles).not.toContain('supervisor');
    expect((await world.as(OWNER).data.reference.listAgents()).map(agent => agent.person.email)).toEqual([SUPERVISOR]);
    expect(world.server.requests.slice(position).some(request => request.method !== 'GET' && /roleassignments|fields/i.test(request.path))).toBe(false);
    await expect(world.as(SUPERVISOR).provisioner.addPeople({ requesters: 'everyone', supervisors: [sam], agents: [] })).rejects.toMatchObject({ code: 'access_denied' });
  });

  it('refuses a second run while the first one is working', async () => {
    const { provisioner } = new World().as(OWNER);
    const options = { requesters: 'named' as const, supervisors: [], agents: [], addStarterSettings: false };
    const first = provisioner.run(options, () => undefined);
    await expect(provisioner.run(options, () => undefined)).rejects.toMatchObject({ rule: 'setupRunning' });
    expect((await first).failed).toEqual([]);
  });
});

describe('start of the app', () => {
  it('leads a site owner from the empty site into the helpdesk', async () => {
    const world = createWorld();
    world.provisioner.state = 'missing';
    render(<HelpdeskApp parts={world.as('sue').parts} />);
    await openWindow();
    await chooseEmployees('Selected users only');
    await userEvent.click(button('Set up application'));
    await userEvent.click(await screen.findByRole('button', { name: 'Open helpdesk' }));
    expect(await screen.findByRole('navigation', { name: 'Helpdesk navigation' })).toBeInTheDocument();
  });

  it('tells everybody else which permission is missing, and changes nothing', async () => {
    const world = createWorld();
    world.provisioner.state = 'incomplete';
    const run = jest.spyOn(world.provisioner, 'run');
    render(<HelpdeskApp parts={world.as('ana').parts} />);
    expect(await screen.findByText(/A site owner with Full Control must complete the setup/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start setup' })).not.toBeInTheDocument();
    expect(run).not.toHaveBeenCalled();
  });

  it('shows the notice about an update to the site owner only', async () => {
    const world = createWorld();
    world.provisioner.state = 'update_available';
    window.location.hash = '#/supervisor/configuration';
    const { unmount } = render(<HelpdeskApp parts={world.as('sue').parts} />);
    expect(await screen.findByText(/Update required/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open "System health"' })).toHaveAttribute('href', '#/supervisor/setup');
    unmount();
    window.location.hash = '#/agent/notifications';
    render(<HelpdeskApp parts={world.as('ana').parts} />);
    await screen.findByRole('heading', { level: 1, name: 'Notifications' });
    expect(screen.queryByText(/Update required/)).not.toBeInTheDocument();
  });

  it('takes the notice away after the repair, without loading the page again', async () => {
    const world = createWorld();
    world.provisioner.state = 'update_available';
    window.location.hash = '#/supervisor/configuration';
    render(<HelpdeskApp parts={world.as('sue').parts} />);
    await userEvent.click(await screen.findByRole('link', { name: 'Open "System health"' }));
    await screen.findByRole('heading', { level: 1, name: 'System health' });
    world.provisioner.state = 'ready';
    const read = jest.spyOn(world.provisioner, 'getState');
    act(() => { window.location.hash = '#/supervisor/configuration'; });
    await screen.findByRole('heading', { level: 1, name: 'Configuration' });
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.queryByText(/Update required/)).not.toBeInTheDocument();
  });

  it('is in the menu of site owners only', () => {
    expect(setupRoutes[0].isVisible?.({ isSiteOwner: false })).toBe(false);
    expect(setupRoutes[0].roles).toEqual(['supervisor']);
  });
});

describe('health', () => {
  const open = async (findings: ISetupFinding[][], result?: ISetupResult): Promise<{ world: ITestWorld; run: jest.SpyInstance; container: HTMLElement }> => {
    const world = createWorld();
    const check = jest.spyOn(world.provisioner, 'check');
    findings.forEach(list => check.mockResolvedValueOnce(list));
    const run = jest.spyOn(world.provisioner, 'run').mockImplementation((_options, onProgress: (progress: ISetupProgress) => void) => {
      onProgress({ percent: 40, current: 'HD_Tickets' });
      return Promise.resolve(result ?? { created: [], failed: [] });
    });
    const { container } = await renderScreen(<HealthScreen />, { role: 'supervisor', path: '/setup', world });
    return { world, run, container };
  };

  it('says that everything is in place, and shows the facts of the installation', async () => {
    const { container } = await open([[]]);
    expect(await screen.findByText('All lists, columns and permissions are valid.')).toBeInTheDocument();
    expect(await screen.findByText('Version of the data structure')).toBeInTheDocument();
    expect(screen.getByText(/SLA alerts are generated only while/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Repair' })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('puts changed permissions first, repairs after a question, and changes no members', async () => {
    const { run } = await open([
      [{ area: 'column', name: 'Status', parent: 'HD_Tickets', problem: 'missing' }, { area: 'permission', name: 'HD_TicketNotes', problem: 'different' }], []
    ]);
    const list = await screen.findByRole('list', { name: 'Lists and permissions' });
    expect(within(list).getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Security The permissions of HD_TicketNotes were changed.', 'The column Status is missing in HD_Tickets.'
    ]);
    await userEvent.click(button('Repair'));
    expect(run).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Repair 2 issues?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Repair' }));
    expect(await screen.findByText('Repair completed.')).toBeInTheDocument();
    expect(await screen.findByText('All lists, columns and permissions are valid.')).toBeInTheDocument();
    expect(run).toHaveBeenCalledWith({ requesters: 'named', supervisors: [], agents: [], addStarterSettings: false }, expect.any(Function));
  });

  it('says what a repair could not do', async () => {
    const wrongType: ISetupFinding = { area: 'column', name: 'Status', parent: 'HD_Tickets', problem: 'different' };
    await open([[wrongType], [wrongType]], { created: [], failed: [{ name: 'HD_Tickets', message: 'The column Status has the type Text instead of Choice.', code: 'unexpected' }] });
    await userEvent.click(await screen.findByRole('button', { name: 'Repair' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Repair' }));
    expect(await screen.findByText(/has the type Text instead of Choice/)).toBeInTheDocument();
    expect(await screen.findByText(/Columns with a different type are not changed/)).toBeInTheDocument();
  });

  it('shows a failed check with a way to try again', async () => {
    const world = createWorld();
    jest.spyOn(world.provisioner, 'check').mockRejectedValueOnce(new AppError('throttled', 'busy')).mockResolvedValue([]);
    await renderScreen(<HealthScreen />, { role: 'supervisor', path: '/setup', world });
    expect(await screen.findByText(/SharePoint is busy/)).toBeInTheDocument();
    await userEvent.click(button('Try again'));
    expect(await screen.findByText('All lists, columns and permissions are valid.')).toBeInTheDocument();
  });

  it('names damaged settings', async () => {
    const world = createWorld();
    world.db.tables.settings.sla_targets = 'x' as never;
    await renderScreen(<HealthScreen />, { role: 'supervisor', path: '/setup', world });
    expect(await screen.findByText(/standard values in use: response targets/)).toBeInTheDocument();
  });
});

describe('texts', () => {
  it('marks as security what widens access', () => {
    const own: ISetupFinding = { area: 'settings', name: 'ReadSecurity', parent: 'HD_Tickets', problem: 'different' };
    expect(isSecurityFinding(own)).toBe(true);
    expect(describeFinding(own)).toContain('no longer limited to their own entries');
    expect(isSecurityFinding({ area: 'settings', name: 'EnableVersioning', parent: 'HD_Tickets', problem: 'different' })).toBe(false);
    expect(isSecurityFinding({ area: 'permission', name: 'Helpdesk Staff', problem: 'missing' })).toBe(false);
    expect(sortFindings([{ area: 'group', name: 'x', problem: 'missing' }, own])[0]).toBe(own);
  });

  it('leaves no placeholder open and has a text for every step and failure', () => {
    const areas: ISetupFinding['area'][] = ['list', 'column', 'index', 'group', 'permission', 'settings'];
    areas.forEach(area => (['missing', 'different'] as const).forEach(problem =>
      expect(describeFinding({ area, name: 'A', parent: 'B', problem })).not.toMatch(/\{\d\}|undefined/)));
    ['HD-Groups', 'HD-Levels', 'HD-Members', 'HD-Access', 'HD-Content', 'schemaVersion', 'HD-Upgrade-2', 'HD_Tickets'].forEach(name =>
      expect(stepText(name)).not.toMatch(/undefined|HD-/));
    expect(adviceFor({ name: 'HD_Tickets', message: '', code: 'access_denied' })).toBe(strings.help_access_denied);
    expect(Object.keys(getRegisteredStrings())).toEqual(expect.arrayContaining(['setup', 'configuration', 'standardMessages']));
  });
});
