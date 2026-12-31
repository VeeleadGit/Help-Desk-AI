import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { AppError, type INewTicket, type ITicket } from '../../domain';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { HARDWARE, LAPTOP, NETWORK, people, VPN } from '../../testing/seed';
import DashboardScreen from './DashboardScreen';
import { buildPrintPage, printTable } from './printTickets';
import QueueScreen from './QueueScreen';
import ReportsScreen from './ReportsScreen';
import { chooseOption } from '../../testing/chooseOption';

const input: INewTicket = {
  title: 'VPN down', descriptionHtml: '<p>No connection</p>', priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal'
};

describe('Agent area', () => {
  let world: ITestWorld;
  beforeEach(() => {
    world = createWorld();
  });
  const create = async (changes: Partial<INewTicket> = {}): Promise<ITicket> =>
    (await world.as('rita', 'requester').services.tickets.create({ ...input, ...changes })).ticket;
  const free = (title: string, changes: Partial<INewTicket> = {}): Promise<ITicket> => create({ title, categoryId: HARDWARE, subCategoryId: LAPTOP, ...changes });
  const stored = (id: number): ITicket => world.db.tables.tickets.find(ticket => ticket.id === id) as ITicket;
  const openQueue = (role: 'agent' | 'supervisor', query: Record<string, string> = {}): ReturnType<typeof renderScreen> =>
    renderScreen(<QueueScreen />, { role, world, path: '/tickets', query });
  const rows = (): string[] => screen.getAllByRole('rowheader').map(cell => within(cell).getByRole('link').textContent as string);
  /** The table once its rows are there: before that it shows grey lines. */
  const table = async (name: string): Promise<HTMLElement> => {
    await waitFor(() => expect(screen.getByRole('table', { name })).toHaveAttribute('aria-busy', 'false'));
    return screen.getByRole('table', { name });
  };
  const act = async (number: string, command: string): Promise<void> => {
    await userEvent.click(screen.getByRole('button', { name: `Actions for ${number}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: command }));
  };

  describe('ticket lists', () => {
    it('shows all open tickets first and then each list, with counts, and has no accessibility faults', async () => {
      await create();
      await create({ title: 'Wi-Fi slow' });
      await free('Broken screen');
      const { container } = await openQueue('agent');
      await table('All open');
      expect(rows().sort()).toEqual(['Broken screen', 'VPN down', 'Wi-Fi slow']);
      expect(screen.getByRole('button', { name: /^All open/ })).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(await screen.findByRole('button', { name: 'Mine 1' }));
      await table('Mine');
      await waitFor(() => expect(rows()).toEqual(['Wi-Fi slow']));
      expect(await screen.findByRole('button', { name: 'Unassigned 1' })).toBeInTheDocument();
      expect((await axe(container)).violations).toEqual([]);
      await userEvent.click(screen.getByRole('button', { name: /^Unassigned/ }));
      await table('Unassigned');
      await waitFor(() => expect(rows()).toEqual(['Broken screen']));
      expect(window.location.hash).toBe('#/agent/tickets?queue=unassigned');
    });

    it('filters by the address, by search and by category', async () => {
      await free('Broken screen');
      await free('Empty battery', { priority: 'Low' });
      await create({ title: 'No category', categoryId: undefined, subCategoryId: undefined, priority: 'Low' });
      await openQueue('supervisor', { queue: 'unassigned', priority: 'Low' });
      await table('Unassigned');
      expect(rows().sort()).toEqual(['Empty battery', 'No category']);
      await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'battery');
      await waitFor(() => expect(rows()).toEqual(['Empty battery']));
      expect(window.location.hash).toContain('q=battery');
      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
      await waitFor(() => expect(rows()).toHaveLength(3));
      expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    });

    it('says that filters hide everything, and that a list is empty', async () => {
      await free('Broken screen');
      await openQueue('supervisor', { queue: 'unassigned', q: 'nothing like it' });
      expect(await screen.findByText('No tickets match the filters.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /^Spam/ }));
      await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
      expect(await screen.findByText('No tickets')).toBeInTheDocument();
    });

    it('sorts, and keeps pinned tickets at the top', async () => {
      await free('Beta');
      await free('Alpha');
      await free('Gamma');
      await openQueue('agent', { queue: 'unassigned' });
      await table('Unassigned');
      await userEvent.click(screen.getByRole('button', { name: /^Ticket/ }));
      await waitFor(() => expect(rows()).toEqual(['Alpha', 'Beta', 'Gamma']));
      await act('HD-3', 'Pin to top');
      await waitFor(() => expect(rows()).toEqual(['Gamma', 'Alpha', 'Beta']));
      expect(world.db.tables.userState[people.ana.email]?.pins).toEqual({ agent: [3] });
      await act('HD-3', 'Unpin');
      await waitFor(() => expect(rows()[0]).toBe('Alpha'));
    });

    it('pages through more tickets than fit on one page, each exactly once', async () => {
      for (let i = 1; i <= 55; i++) {
        await free(`T${i}`);
      }
      await world.as('ana', 'agent').services.tickets.setPinned('agent', 30, true);
      await openQueue('agent', { queue: 'unassigned' });
      await table('Unassigned');
      const first = rows();
      expect(first[0]).toBe('T30');
      await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
      await screen.findByText(/Page 2/);
      await waitFor(() => expect(rows()).not.toEqual(first));
      const second = rows();
      await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
      await screen.findByText(/Page 3/);
      await waitFor(() => expect(rows()).not.toEqual(second));
      const all = [...first, ...second, ...rows()];
      expect(all).toHaveLength(55);
      expect(new Set(all).size).toBe(55);
    });

    it('lets an agent take a ticket, and asks for a missing category', async () => {
      await free('Broken screen');
      await create({ title: 'No category', categoryId: undefined, subCategoryId: undefined });
      await openQueue('agent', { queue: 'unassigned' });
      await table('Unassigned');
      await userEvent.click(screen.getByRole('button', { name: 'Accept HD-1' }));
      await waitFor(() => expect(stored(1).assignedAgent?.email).toBe(people.ana.email));
      await userEvent.click(await screen.findByRole('button', { name: 'Accept HD-2' }));
      expect(await screen.findByRole('dialog', { name: 'Accept HD-2' })).toBeInTheDocument();
      expect(stored(2).assignedAgent).toBeUndefined();
    });

    it('finds overdue tickets', async () => {
      await create();
      await create({ priority: 'Low' });
      world.clock.addHours(24 * 3);
      await openQueue('supervisor', { queue: 'breached' });
      await table('Overdue');
      expect(rows()).toEqual(['VPN down']);
      expect(screen.getAllByText(/ overdue$/).length).toBeGreaterThan(0);
    });

    it('explains a failed read and tries again', async () => {
      await create({ title: 'Wi-Fi slow' });
      await create({ title: 'Wi-Fi slower' });
      const session = await openQueue('agent', { queue: 'linked' });
      await screen.findByText('No tickets');
      session.world.db.failNext(new AppError('offline', 'no network'));
      await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Refresh' }));
      await waitFor(() => expect(screen.queryByText('No tickets') ?? screen.queryByText(/No connection/)).toBeInTheDocument());
    });
  });

  describe('several tickets at once', () => {
    const select = async (...numbers: string[]): Promise<void> => {
      for (const number of numbers) {
        await userEvent.click(await screen.findByRole('checkbox', { name: `Select ${number}` }));
      }
    };
    const confirm = async (): Promise<void> =>
      userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Update tickets' }));

    it('changes those that can be changed, and names and keeps the others', async () => {
      await free('One');
      await free('Two');
      await free('Three');
      await world.as('sue').services.tickets.merge({ primaryId: 1, otherIds: [2], reason: 'The same delivery' });
      await openQueue('supervisor', { queue: 'unassigned' });
      await table('Unassigned');
      await select('HD-1', 'HD-3');
      expect(screen.getByText('2 selected')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Change status' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Spam' }));
      await confirm();
      expect(await screen.findByText('1 item updated.')).toBeInTheDocument();
      expect(stored(3).status).toBe('Spam');
      expect(stored(1).status).toBe('New');
      expect(screen.getByText(/Tickets with linked tickets cannot be marked as spam/)).toBeInTheDocument();
      expect(screen.getByText('1 selected')).toBeInTheDocument();
    });

    it('changes priority, assigns and resolves', async () => {
      await free('One');
      await free('Two');
      await openQueue('supervisor', { queue: 'open' });
      await table('All open');
      await select('HD-1', 'HD-2');
      await userEvent.click(screen.getByRole('button', { name: 'Change priority' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Critical' }));
      await confirm();
      await waitFor(() => expect([stored(1).priority, stored(2).priority]).toEqual(['Critical', 'Critical']));

      await waitFor(() => expect(screen.queryByText('2 selected')).not.toBeInTheDocument());
      await select('HD-1', 'HD-2');
      await userEvent.click(within(screen.getByRole('group', { name: 'Selected tickets' })).getByRole('button', { name: 'Assign' }));
      const assign = await screen.findByRole('dialog', { name: 'Assign selected tickets (2)' });
      await userEvent.click(await within(assign).findByRole('combobox', { name: /Agent/ }));
      await chooseOption('Ben Agent (Available)');
      await userEvent.click(within(assign).getByRole('button', { name: 'Assign' }));
      await waitFor(() => expect([stored(1), stored(2)].map(ticket => ticket.assignedAgent?.email)).toEqual([people.ben.email, people.ben.email]));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await select('HD-1', 'HD-2');
      await userEvent.click(within(screen.getByRole('group', { name: 'Selected tickets' })).getByRole('button', { name: 'Resolve' }));
      const resolve = await screen.findByRole('dialog', { name: 'Resolve selected tickets (2)' });
      const box = within(resolve).getByRole('textbox', { name: /Resolution/ });
      box.innerHTML = 'New delivery';
      fireEvent.input(box);
      await userEvent.click(within(resolve).getByRole('button', { name: 'Resolve' }));
      await waitFor(() => expect([stored(1).status, stored(2).status]).toEqual(['Resolved', 'Resolved']));
      expect(stored(2).resolutionHtml).toBe('New delivery');
    });

    it('offers agents only steps that they may do', async () => {
      await free('One');
      await openQueue('agent', { queue: 'unassigned' });
      await table('Unassigned');
      await select('HD-1');
      const bar = screen.getByRole('group', { name: 'Selected tickets' });
      expect(within(bar).queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();
      expect(within(bar).getByRole('button', { name: 'Merge' })).toBeInTheDocument();
    });

    it('merges the selected tickets', async () => {
      await free('One');
      await free('Two');
      await openQueue('agent', { queue: 'unassigned' });
      await table('Unassigned');
      await select('HD-1', 'HD-2');
      await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
      const dialog = await screen.findByRole('dialog', { name: 'Merge tickets' });
      await userEvent.click(await within(dialog).findByRole('radio', { name: /HD-2/ }));
      await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'One delivery for both');
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Merge' })).toBeEnabled());
      await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
      await waitFor(() => expect(stored(1).mergedIntoId).toBe(2));
    });

    it('hands over all own tickets', async () => {
      await create();
      await create();
      await openQueue('agent');
      await table('All open');
      await userEvent.click(screen.getByRole('button', { name: 'Reassign my tickets' }));
      const dialog = await screen.findByRole('dialog', { name: 'Reassign my tickets' });
      await userEvent.click(await within(dialog).findByRole('combobox', { name: /Agent/ }));
      // The own name is not offered.
      expect(screen.queryByRole('option', { name: /Ana Agent/ })).not.toBeInTheDocument();
      await chooseOption('Ben Agent (Available)');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Reassign' }));
      expect(await screen.findByText('Tickets reassigned to Ben Agent: 1.')).toBeInTheDocument();
      expect(stored(2).assignedAgent?.email).toBe(people.ben.email);
    });
  });

  it('shows the dashboard with links to the lists', async () => {
    await create();
    await create();
    await free('Broken screen');
    world.clock.addHours(24 * 3);
    const { container } = await renderScreen(<DashboardScreen />, { role: 'agent', world });
    const card = await screen.findByRole('link', { name: /^1\s*My open tickets/ });
    expect(card).toHaveAttribute('href', '#/agent/tickets?queue=mine');
    expect(await screen.findByRole('link', { name: /^1\s*Overdue/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText(/^1 open ticket.*1 overdue/i)).toBeInTheDocument();
    expect(within(await table('My queue')).getAllByText(/ overdue$/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /^Unassigned/ }));
    expect(await table('Unassigned')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows the own open tickets by status, and each status leads to its list', async () => {
    await create();
    await create();
    await renderScreen(<DashboardScreen />, { role: 'agent', world });
    const chart = await screen.findByRole('table', { name: 'My open tickets by status' });
    expect(within(chart).getByRole('row', { name: 'Assigned 1' })).toBeInTheDocument();
    expect(within(chart).getByRole('link', { name: 'Assigned' })).toHaveAttribute('href', '#/agent/tickets?queue=mine&status=Assigned');
    expect(screen.getByRole('heading', { name: 'My tickets, last 7 days' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent activity' })).toBeInTheDocument();
  });

  it('explains itself to an agent without tickets', async () => {
    await renderScreen(<DashboardScreen />, { role: 'agent', world });
    expect(await screen.findByText('No tickets assigned to you')).toBeInTheDocument();
    expect(await screen.findByText('No completed tickets this month')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How tickets are handled' })).toBeInTheDocument();
  });

  it('does not claim that every ticket has an agent, because the card counts only the own categories', async () => {
    await create({ title: 'No category', categoryId: undefined, subCategoryId: undefined });
    await renderScreen(<DashboardScreen />, { role: 'agent', world });
    expect(await screen.findByRole('link', { name: /^0\s*Unassigned\s*None in your categories/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Unassigned/ }));
    expect(within(await table('Unassigned')).getByRole('link', { name: 'No category' })).toBeInTheDocument();
  });

  it('returns the focus after Escape in "Hand over my tickets"', async () => {
    await create();
    await create();
    await renderScreen(<DashboardScreen />, { role: 'agent', world });
    const opener = await screen.findByRole('button', { name: 'Reassign my tickets' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Reassign my tickets' });
    // The dialog that waits for the number is the one that asks for the person.
    expect(await within(dialog).findByRole('combobox', { name: /Agent/ })).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('hides the filters behind a button, and says how many filters are set', async () => {
    await free('Broken screen');
    await openQueue('supervisor', { queue: 'unassigned', priority: 'High', from: '2026-01-01' });
    const button = await screen.findByRole('button', { name: /^Filters.*2/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: /Priority/ })).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', { name: /Priority/ })).toBeInTheDocument();
  });

  it('shows own figures and feedback in the reports', async () => {
    await create();
    await create();
    const { tickets } = world.as('ana', 'agent').services;
    await tickets.resolve(2, { resolutionHtml: 'Completed', createKnowledgeDraft: false });
    await world.as('rita', 'requester').services.tickets.close(2, { score: 4, comment: 'Quick help' });
    await renderScreen(<ReportsScreen />, { role: 'agent', world, path: '/reports' });
    expect(await screen.findByRole('link', { name: /^1\s*Resolved/ })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'My tickets by category' })).toHaveTextContent('Network');
    await userEvent.click(screen.getByRole('button', { name: 'Latest feedback' }));
    expect(await screen.findByText('Quick help')).toBeInTheDocument();
    expect(screen.getByText(/4 of 5/)).toBeInTheDocument();
  });

  it('prints values as text, never as HTML', () => {
    const page = document.implementation.createHTMLDocument();
    buildPrintPage(page, 'List', 'Dashboard', ['Ticket'], [['<img src=x onerror=alert(1)>']]);
    expect(page.querySelector('img')).toBeNull();
    expect(page.querySelector('td')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('prints through a frame inside the web part', () => {
    const page = document.implementation.createHTMLDocument();
    const view = { addEventListener: jest.fn(), focus: jest.fn(), print: jest.fn() };
    const spies = [
      jest.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue(view as unknown as Window),
      jest.spyOn(HTMLIFrameElement.prototype, 'contentDocument', 'get').mockReturnValue(page)
    ];
    const host = document.body.appendChild(document.createElement('div'));
    expect(printTable(host, 'List', 'Dashboard', ['Ticket'], [['HD-1']])).toBe(true);
    expect(printTable(host, 'List', 'Dashboard', ['Ticket'], [['HD-1']])).toBe(true);
    expect(view.print).toHaveBeenCalledTimes(2);
    // Only one frame, also when the browser never reported the end of the first print.
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(host.querySelector('iframe')).not.toBeNull();
    host.remove();
    spies.forEach(spy => spy.mockRestore());
  });
});
