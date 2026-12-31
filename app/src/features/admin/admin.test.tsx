import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { chooseOption } from '../../testing/chooseOption';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { people } from '../../testing/seed';
import OverviewScreen from './OverviewScreen';
import PeopleScreen from './PeopleScreen';
import { adminRoutes } from './routes';

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(60000);

/** Sue is a supervisor and owns the site. */
const openPeople = async (world: ITestWorld, query?: Record<string, string>): ReturnType<typeof renderScreen> => {
  const result = await renderScreen(<PeopleScreen />, { role: 'supervisor', world, path: '/people', query });
  await screen.findByRole('heading', { level: 1, name: 'Users and roles' });
  return result;
};
const addPerson = async (name: string): Promise<void> => {
  await userEvent.type(await screen.findByRole('combobox', { name: /^Search user or group/ }), name.slice(0, 4));
  await chooseOption(new RegExp(name));
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
};

describe('pages for site owners', () => {
  it('have an entry only for them', () => {
    const visible = (isSiteOwner: boolean): number => adminRoutes.filter(route => route.isVisible?.({ isSiteOwner })).length;
    expect(visible(true)).toBe(3);
    expect(visible(false)).toBe(0);
  });
});

describe('people', () => {
  it('shows each role with its SharePoint group and no accessibility faults', async () => {
    const world = createWorld();
    const { container } = await openPeople(world);
    expect(await screen.findByRole('list', { name: 'Agents' })).toHaveTextContent(people.ana.email);
    expect(screen.getByRole('button', { name: /^Agents/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/SharePoint group: HD-Agents/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Administrators/ })).toHaveTextContent('Setup, users and branding');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('adds a person to a group and notes it in the history', async () => {
    const world = createWorld();
    await openPeople(world);
    await addPerson('Rita');
    await waitFor(() => expect(world.db.tables.people.find(person => person.email === people.rita.email)?.roles).toContain('agent'));
    expect(await screen.findByText(/was added to Agents/)).toBeInTheDocument();
    expect(world.db.tables.audit.some(entry => entry.action === 'Config Added' && entry.title === 'Users and roles: Agents')).toBe(true);
  });

  it('asks before it removes somebody, and then removes', async () => {
    const world = createWorld();
    await openPeople(world);
    await userEvent.click(await screen.findByRole('button', { name: `Remove ${people.ben.name}` }));
    const dialog = await screen.findByRole('dialog', { name: `Remove ${people.ben.name} from Agents?` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(world.db.tables.people.find(person => person.email === people.ben.email)?.roles).not.toContain('agent'));
  });

  it('offers no removal of admins, who are added in SharePoint', async () => {
    const world = createWorld();
    await openPeople(world, { role: 'admin' });
    expect(await screen.findByText(/They are managed in SharePoint/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
  });

  it('asks before it opens the helpdesk for the whole organization', async () => {
    const world = createWorld();
    await openPeople(world, { role: 'requester' });
    await userEvent.click(await screen.findByRole('button', { name: 'Grant access to all users' }));
    const dialog = await screen.findByRole('dialog', { name: 'Grant access to the entire organization?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant access' }));
    expect(await screen.findByRole('list', { name: 'Employees' })).toHaveTextContent('All users in the organization');
  });
});

describe('overview', () => {
  it('shows the state of the helpdesk and what is left to do', async () => {
    const world = createWorld();
    const { container } = await renderScreen(<OverviewScreen />, { role: 'supervisor', world, path: '/admin' });
    expect(await screen.findByText('Team members')).toBeInTheDocument();
    expect(await screen.findByText('Completed tickets')).toBeInTheDocument();
    expect(await screen.findByText('Action items')).toBeInTheDocument();
    expect(screen.queryByText(/assistant|Azure/i)).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });
});
