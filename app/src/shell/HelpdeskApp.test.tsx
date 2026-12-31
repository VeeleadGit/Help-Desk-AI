import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { AppError } from '../domain';
import { createWorld, type ITestWorld } from '../testing/harness';
import { people } from '../testing/seed';
import { HelpdeskApp } from './HelpdeskApp';

const open = (world: ITestWorld, person: keyof typeof people): ReturnType<typeof render> =>
  render(<HelpdeskApp parts={world.as(person).parts} />);

describe('HelpdeskApp', () => {
  beforeEach(() => {
    window.location.hash = '';
  });

  it('explains missing access in plain words and lets the user check again', async () => {
    const world = createWorld();
    open(world, 'nora');
    expect(await screen.findByText('Access required')).toBeInTheDocument();
    expect(screen.getByText('Signed in as Nora Nobody (nora@contoso.com)')).toBeInTheDocument();
    world.db.tables.people.find(person => person.email === people.nora.email)?.roles.push('requester');
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('navigation', { name: 'Helpdesk navigation' })).toBeInTheDocument();
  });

  it('tells people that setup is not finished', async () => {
    const world = createWorld();
    world.provisioner.state = 'missing';
    open(world, 'rita');
    expect(await screen.findByText('Setup required')).toBeInTheDocument();
  });

  it('shows a start failure with a way to try again', async () => {
    const world = createWorld();
    world.db.failNext(new AppError('offline', 'no network'));
    open(world, 'rita');
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('navigation', { name: 'Helpdesk navigation' })).toBeInTheDocument();
  });

  it('opens a link in a role that the user has, and offers no role switch to people with one role', async () => {
    window.location.hash = '#/supervisor/notifications';
    open(createWorld(), 'rita');
    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Role' })).not.toBeInTheDocument();
  });

  it('switches roles and remembers the last one', async () => {
    const world = createWorld();
    window.location.hash = '#/supervisor/notifications';
    open(world, 'sue');
    await screen.findByRole('heading', { level: 1, name: 'Notifications' });
    const roles = screen.getByRole('group', { name: 'Role' });
    // She also owns the site.
    expect(within(roles).getAllByRole('button').map(item => item.textContent)).toEqual(['Employee', 'Agent', 'Supervisor', 'Admin']);
    expect(within(roles).getByRole('button', { name: 'Supervisor' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(roles).getByRole('button', { name: 'Agent' }));
    await waitFor(() => expect(window.location.hash).toBe('#/agent/dashboard'));
    await waitFor(() => expect(world.db.tables.userState[people.sue.email]?.view).toEqual({ lastRole: 'agent' }));
  });

  it('shows unread messages in the bell, marks them as read, and has no accessibility faults', async () => {
    const world = createWorld();
    await world.as('rita').services.tickets.create({ title: 'Printer', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    window.location.hash = '#/supervisor/notifications';
    const { container } = open(world, 'sue');
    const list = await screen.findByRole('main');
    expect(await within(list).findByText(/Unassigned ticket/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.click(within(list).getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('button', { name: 'Notifications, none unread' })).toBeInTheDocument();
  });

  it('has a heading and a main area before the app is open, and keeps the keyboard there (UX-13, AUT-4)', async () => {
    const world = createWorld();
    world.db.failNext(new AppError('offline', ''));
    const { container } = open(world, 'nora');
    expect(await screen.findByRole('heading', { level: 1, name: 'The helpdesk could not be loaded' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Try again' }));
    const title = await screen.findByRole('heading', { level: 1, name: 'Access required' });
    expect(title).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('opens the phone menu at its first entry and closes it with Escape (UX-16)', async () => {
    window.location.hash = '#/requester/nowhere';
    open(createWorld(), 'rita');
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('navigation', { name: 'Helpdesk navigation' });
    expect(within(menu).getAllByRole('link')[0]).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus();
  });

  it('groups a long menu, folds it to icons with their names, and remembers that', async () => {
    window.localStorage.clear();
    window.location.hash = '#/supervisor/notifications';
    const { unmount, container } = open(createWorld(), 'sue');
    const menu = await screen.findByRole('navigation', { name: 'Helpdesk navigation' });
    const names = (group: string): (string | null)[] => within(within(menu).getByRole('list', { name: group })).getAllByRole('link').map(link => link.textContent);
    expect(names('Workspace')).toEqual(['Dashboard']);
    expect(names('Team')).toEqual(['Tickets', 'Insights', 'Configuration']);
    // The menu starts folded.
    const toggle = within(menu).getByRole('button', { name: 'Expand menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(within(menu).getByRole('button', { name: 'Collapse menu' })).toHaveFocus();
    expect(within(menu).getByRole('link', { name: 'Insights' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    unmount();
    open(createWorld(), 'sue');
    expect(await screen.findByRole('button', { name: 'Collapse menu' })).toHaveAttribute('aria-expanded', 'true');
    window.localStorage.clear();
  });

  it('shows requesters only what they need, with the number of their open tickets', async () => {
    const world = createWorld();
    await world.as('rita').services.tickets.create({ title: 'Printer', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    open(world, 'rita');
    const menu = await screen.findByRole('navigation', { name: 'Helpdesk navigation' });
    await waitFor(() => expect(within(menu).getAllByRole('link').map(link => link.textContent)).toEqual(['Dashboard', 'My tickets 1']));
  });


  it('names the time zone of the dates, without links to pages outside the helpdesk (QA-11)', async () => {
    open(createWorld(), 'rita');
    const footer = (await screen.findByText('Times: (UTC+00:00) Dublin, Edinburgh, Lisbon, London')).closest('footer') as HTMLElement;
    expect(within(footer).queryByRole('link')).not.toBeInTheDocument();
  });

  it('leads back from every page, to the page the user came from', async () => {
    const world = createWorld();
    await world.as('rita').services.tickets.create({ title: 'Printer', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    window.location.hash = '#/requester/home';
    open(world, 'rita');
    const main = await screen.findByRole('main');
    const wayBack = (): HTMLElement | null => within(main).queryByRole('link', { name: /^Back to/ });
    await userEvent.click((await within(main).findAllByRole('link', { name: /Printer/ }))[0]);
    await waitFor(() => expect(wayBack()).toHaveTextContent('Back to dashboard'));
    act(() => { window.location.hash = '#/requester/notifications'; });
    await waitFor(() => expect(wayBack()).toHaveTextContent('Back to dashboard'));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Helpdesk navigation' })).getByRole('link', { name: /My tickets/ }));
    await waitFor(() => expect(within(main).getByRole('heading', { level: 1 })).toHaveTextContent('My tickets'));
    expect(wayBack()).toHaveTextContent('Back to dashboard');
    await userEvent.click((await within(main).findAllByRole('link', { name: /Printer/ }))[0]);
    await waitFor(() => expect(wayBack()).toHaveTextContent('Back to my tickets'));
    await userEvent.click(wayBack() as HTMLElement);
    await waitFor(() => expect(wayBack()).toHaveTextContent('Back to dashboard'));
    await userEvent.click(wayBack() as HTMLElement);
    await waitFor(() => expect(window.location.hash).toBe('#/requester/home'));
    await waitFor(() => expect(wayBack()).not.toBeInTheDocument());
  });

  it('finds tickets by number and articles by word', async () => {
    const world = createWorld();
    await world.as('rita').services.tickets.create({ title: 'Printer is empty', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    window.location.hash = '#/requester/notifications';
    open(world, 'rita');
    await userEvent.type(await screen.findByRole('searchbox'), 'HD-1{Enter}');
    expect(await screen.findByRole('link', { name: /^HD-1: Printer is empty/ })).toHaveAttribute('href', '#/requester/tickets/1');
  });
});
