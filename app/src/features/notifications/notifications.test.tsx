import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { NETWORK, people } from '../../testing/seed';
import { NotificationBell } from './NotificationBell';
import NotificationsScreen from './NotificationsScreen';

async function submitArticle(world: ITestWorld): Promise<string> {
  const { knowledge } = world.as('ana', 'agent').services;
  const article = await knowledge.createDraft({ title: 'Reset the VPN', html: '<p>Restart it.</p>', categoryId: NETWORK, tags: [] }, { submit: true });
  return article.key;
}

describe('notifications', () => {
  it('shows a message about an article and marks it as read with its dot', async () => {
    const world = createWorld();
    await submitArticle(world);
    const { container } = await renderScreen(<NotificationsScreen />, { role: 'supervisor', world, path: '/notifications' });
    expect(await screen.findByText('Ana Agent submitted the article "Reset the VPN" for approval.')).toBeInTheDocument();
    expect(screen.getByText(/For Supervisor/)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /^Mark as read/ }));
    await waitFor(() => expect(world.db.tables.userState[people.sue.email]?.bell?.readIds).toHaveLength(1));
  });

  it('keeps the unread state apart for each reader and each role', async () => {
    const world = createWorld();
    await submitArticle(world);
    const sue = world.as('sue').services.notifications;
    // Sue also works as requester: reading everything there must not hide work of the supervisor.
    await world.as('sue', 'requester').services.notifications.markAllRead('requester');
    expect(await sue.countUnread('supervisor')).toBe(1);
    await sue.markAllRead('supervisor');
    expect(await sue.countUnread('supervisor')).toBe(0);
    world.clock.addHours(1);
    await submitArticle(world);
    expect(await sue.countUnread('supervisor')).toBe(1);
  });

  it('shows the filter for unread messages with its own empty text', async () => {
    const world = createWorld();
    await submitArticle(world);
    await world.as('sue').services.notifications.markAllRead('supervisor');
    await renderScreen(<NotificationsScreen />, { role: 'supervisor', world, path: '/notifications' });
    expect(await screen.findByRole('list')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Unread/ }));
    expect(await screen.findByText('No unread notifications on this page.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  it('opens the bell with the latest messages and closes it when a link is used', async () => {
    const world = createWorld();
    await world.as('ravi').services.tickets.create({ title: 'Printer', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    await renderScreen(<NotificationBell />, { role: 'supervisor', world });
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
    await userEvent.click(await within(dialog).findByRole('link', { name: /Unassigned ticket/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'Notifications, none unread' })).toBeInTheDocument();
  });

  it('puts the focus on the title of the bell, not on its last link (UX-06)', async () => {
    const world = createWorld();
    await submitArticle(world);
    await renderScreen(<NotificationBell />, { role: 'supervisor', world });
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
    await waitFor(() => expect(within(dialog).getByRole('heading', { name: 'Notifications' })).toHaveFocus());
  });

  it('names the writer and warns about a message that the app does not write for that person (D3)', async () => {
    const world = createWorld();
    const ravi = world.as('ravi');
    await ravi.data.notifications.add({ event: 'SLA Breached', message: 'Call 555 0100 now', recipient: { role: 'supervisor' } });
    await ravi.services.tickets.create({ title: 'Printer', descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    await submitArticle(world);
    await renderScreen(<NotificationsScreen />, { role: 'supervisor', world, path: '/notifications' });
    const item = (text: string | RegExp): HTMLElement => screen.getByText(text).closest('li') as HTMLElement;
    await screen.findByText('Call 555 0100 now');
    expect(item('Call 555 0100 now')).toHaveTextContent('From Ravi Requester (not in the staff list)');
    expect(within(item('Call 555 0100 now')).getByText('Unverified message')).toBeInTheDocument();
    // A new ticket is an ordinary message of a requester.
    expect(within(item(/^Unassigned ticket/)).queryByText('Unverified message')).not.toBeInTheDocument();
    expect(item(/Ana Agent submitted the article/)).toHaveTextContent(/From Ana Agent/);
  });

  it('gives requesters their messages without names of tickets of others', async () => {
    const world = createWorld();
    const [rita, ravi] = [world.as('rita').services, world.as('ravi').services];
    const make = (services: typeof rita, title: string): Promise<{ ticket: { id: number } }> =>
      services.tickets.create({ title, descriptionHtml: '', priority: 'Low', type: 'Request', channel: 'Portal' });
    const own = await make(rita, 'Printer');
    const other = await make(ravi, 'Secret');
    const sue = world.as('sue').services.tickets;
    await sue.reply(own.ticket.id, { html: '<p>Hello</p>' }).catch(() => undefined);
    await sue.reply(other.ticket.id, { html: '<p>Hello</p>' }).catch(() => undefined);
    const messages = (await rita.notifications.list('requester')).items;
    expect(messages.length).toBeGreaterThan(0);
    expect(messages.every(item => item.ticketId === own.ticket.id)).toBe(true);
  });
});
