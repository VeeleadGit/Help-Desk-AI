import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { AppError, type INewTicket, type ITicket } from '../../domain';
import { clearTicketDraft, offerTicketDraft, readTicketDraft, saveTicketDraft } from '../../services';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { type IRenderOptions, renderScreen } from '../../testing/renderScreen';
import { NETWORK, people, VPN } from '../../testing/seed';
import { AssistantHost } from '../assistant';
import HomeScreen, { greeting } from './HomeScreen';
import MyTicketsScreen from './MyTicketsScreen';
import NewTicketScreen from './NewTicketScreen';
import RequesterTicketScreen from './RequesterTicketScreen';
import { chooseOption } from '../../testing/chooseOption';

jest.setTimeout(20000);

const input = (title: string, more: Partial<INewTicket> = {}): INewTicket => ({
  title, descriptionHtml: `<p>${title}</p>`, priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal', ...more
});
async function raise(world: ITestWorld, title: string, more?: Partial<INewTicket>, person: 'rita' | 'ravi' = 'rita'): Promise<ITicket> {
  return (await world.as(person).services.tickets.create(input(title, more))).ticket;
}
const resolve = async (world: ITestWorld, id: number): Promise<void> => {
  await world.as('ana', 'agent').services.tickets.resolve(id, { resolutionHtml: '<p>Fixed.</p>', createKnowledgeDraft: false });
};
const requester = (options: Partial<IRenderOptions> = {}): IRenderOptions => ({ role: 'requester', ...options });
const rowOf = (title: string): HTMLElement | null => screen.getByRole('link', { name: title }).closest('tr');
/** `user-event` cannot type into an editor in jsdom, so the test writes as the browser does. */
const writeDescription = (html: string): void => {
  const editor = screen.getByRole('textbox', { name: /Description/ });
  act(() => {
    editor.innerHTML = html;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const choose = async (label: RegExp, option: RegExp | string): Promise<void> => {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await chooseOption(option);
};

/** Categories are tiles, of which one is chosen. */
const pick = async (group: RegExp, name: string): Promise<void> => userEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }));

beforeEach(() => clearTicketDraft());

describe('Home', () => {
  it('greets the person, shows the own tickets and has no accessibility faults', async () => {
    const world = createWorld();
    const mine = await raise(world, 'Mine');
    await raise(world, 'Foreign', {}, 'ravi');
    const { container } = await renderScreen(<HomeScreen />, requester({ world }));
    expect(await screen.findByRole('link', { name: 'Mine' })).toHaveAttribute('href', `#/requester/tickets/${mine.id}`);
    expect(screen.queryByText('Foreign')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Good (morning|afternoon|evening), Rita$/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tickets by month' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('explains the way of a ticket to somebody without one', async () => {
    await renderScreen(<HomeScreen />, requester());
    expect(await screen.findByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tickets by month' })).not.toBeInTheDocument();
  });

  it('leads from each number to the tickets that it counts', async () => {
    const world = createWorld();
    await raise(world, 'Open one');
    await resolve(world, (await raise(world, 'Done')).id);
    await renderScreen(<HomeScreen />, requester({ world }));
    const card = async (name: RegExp): Promise<string | null> => (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await card(/1\s*Open tickets/)).toBe('#/requester/tickets?status=open');
    expect(await card(/0\s*Response required/)).toBe('#/requester/tickets?status=Pending');
    expect(await card(/1\s*Resolved this month/)).toBe('#/requester/tickets?status=resolvedThisMonth');
    expect(await card(/2\s*All tickets/)).toBe('#/requester/tickets');
  });

  it.each([[8, 'Good morning, Rita'], [14, 'Good afternoon, Rita'], [20, 'Good evening, Rita']])('greets at %s:00 with "%s"', (hour, text) => {
    expect(greeting('Rita Requester', new Date(2026, 11, 1, hour))).toBe(text);
  });

  it('opens the assistant with a common question and does not send it', async () => {
    await renderScreen(<><HomeScreen /><AssistantHost hasButton={false} /></>, requester());
    await userEvent.click(await screen.findByRole('button', { name: 'Slow laptop performance' }));
    expect(await screen.findByRole('textbox')).toHaveValue('Slow laptop performance');
  });

  it('counts only own tickets that wait for a reply, and leads to them', async () => {
    const world = createWorld();
    await raise(world, 'Mine');
    await raise(world, 'Foreign', {}, 'ravi');
    world.db.tables.tickets.forEach(ticket => { ticket.status = 'Pending'; });
    await renderScreen(<HomeScreen />, requester({ world }));
    expect(await screen.findByText(/1 ticket requires your response/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 ticket requires your response.' })).toHaveAttribute('href', '#/requester/tickets?status=Pending');
  });
});

describe('My tickets', () => {
  it('finds, filters and clears, with the filters in the address', async () => {
    const world = createWorld();
    await raise(world, 'Printer', { priority: 'Low' });
    const vpn = await raise(world, 'VPN', { channel: 'Assistant' });
    await resolve(world, vpn.id);
    const { container } = await renderScreen(<MyTicketsScreen />, requester({ world, path: '/tickets' }));
    expect(await screen.findByRole('link', { name: 'Printer' })).toHaveAttribute('href', '#/requester/tickets/1');
    expect(rowOf('VPN')).toHaveTextContent('Resolved');
    expect((await axe(container)).violations).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Open' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'VPN' })).not.toBeInTheDocument());
    expect(window.location.hash).toBe('#/requester/tickets?status=open');

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'nothing');
    expect(await screen.findByText('No tickets match the filters')).toBeInTheDocument();
    expect(window.location.hash).toContain('q=nothing');
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: 'VPN' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/requester/tickets');

    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await choose(/^Channel/, 'Assistant');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Printer' })).not.toBeInTheDocument());
  });

  it('shows the same tickets as the summary "Resolved this month"', async () => {
    const world = createWorld();
    const early = await raise(world, 'Early');
    await resolve(world, early.id);
    world.db.tables.tickets[0].resolvedAt = '2026-11-20T10:00:00.000Z';
    const late = await raise(world, 'Late');
    await resolve(world, late.id);
    await renderScreen(<MyTicketsScreen />, requester({ world, path: '/tickets', query: { status: 'resolvedThisMonth' } }));
    expect(await screen.findByRole('link', { name: 'Late' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Early' })).not.toBeInTheDocument();
    expect((await world.as('rita').services.reports.getRequesterSummary()).data.resolvedThisMonth).toBe(1);
  });

  it('pins a ticket for this user only and shows it first on every sorting', async () => {
    const world = createWorld();
    await raise(world, 'AAA');
    world.clock.addHours(1);
    await raise(world, 'BBB');
    await renderScreen(<MyTicketsScreen />, requester({ world, path: '/tickets' }));
    await screen.findByRole('link', { name: 'AAA' });
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('BBB');
    await userEvent.click(screen.getByRole('button', { name: 'Pin HD-1' }));
    await waitFor(() => expect(screen.getAllByRole('row')[1]).toHaveTextContent('AAA'));
    expect(screen.getByRole('button', { name: 'Unpin HD-1' })).toBeInTheDocument();
    expect(world.db.tables.userState[people.rita.email]?.pins).toEqual({ requester: [1] });
    expect(await world.as('ravi').services.tickets.getPins('requester')).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.click(screen.getByRole('switch', { name: /Pinned only/ }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'BBB' })).not.toBeInTheDocument());
  });

  it('pages without losing or repeating a ticket', async () => {
    const world = createWorld();
    for (let i = 1; i <= 53; i++) {
      await raise(world, `Ticket ${i}`);
    }
    await world.as('rita').services.tickets.setPinned('requester', 2, true);
    await renderScreen(<MyTicketsScreen />, requester({ world, path: '/tickets', query: { sort: 'id' } }));
    await screen.findByRole('link', { name: 'Ticket 53' });
    const titles = (): string[] => screen.getAllByRole('link').map(link => link.textContent ?? '').filter(text => /^Ticket \d+$/.test(text));
    const first = titles();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByRole('link', { name: 'Ticket 1' });
    const all = [...first, ...titles()];
    expect(new Set(all).size).toBe(53);
    expect(all).toHaveLength(53);
    expect(first[0]).toBe('Ticket 2');
  });

  it('shows an error with a way to try again', async () => {
    const world = createWorld();
    await raise(world, 'Printer');
    const { session } = await renderScreen(<div />, requester({ world }));
    expect(session).toBeDefined();
    const query = jest.spyOn(Object.getPrototypeOf(session.services.tickets), 'query').mockRejectedValueOnce(new AppError('throttled', 'x'));
    await renderScreen(<MyTicketsScreen />, requester({ world, path: '/tickets' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Printer' })).toBeInTheDocument();
    query.mockRestore();
  });
});

describe('New ticket', () => {
  const fill = async (): Promise<void> => {
    await userEvent.type(await screen.findByRole('textbox', { name: /Subject/ }), 'Printer is broken');
    writeDescription('<p>Since today</p>');
    await pick(/^Category/, 'Network');
    await pick(/^Sub-category/, 'VPN');
  };

  it('explains what is missing, moves the focus there and keeps the text', async () => {
    const { container, world } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await userEvent.type(await screen.findByRole('textbox', { name: /Subject/ }), '   ');
    writeDescription('<p>Since today</p>');
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    expect(await screen.findByText('Enter a subject.')).toBeInTheDocument();
    expect(screen.getByText('Select a category.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveFocus());
    expect(screen.getByRole('textbox', { name: /Description/ })).toHaveTextContent('Since today');
    expect(world.db.tables.tickets).toHaveLength(0);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('creates one ticket with its file, also after a double click, and opens it', async () => {
    const { container, world } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await fill();
    const file = new File(['text'], 'photo.png', { type: 'image/png' });
    await userEvent.upload(container.querySelector('input[type="file"]') as HTMLInputElement, file);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/1'));
    expect(world.db.tables.tickets).toHaveLength(1);
    expect(world.db.tables.tickets[0]).toMatchObject({ title: 'Printer is broken', type: 'Incident', priority: 'Medium', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal' });
    expect(world.db.tables.tickets[0].requester.email).toBe(people.rita.email);
    expect(world.db.tables.ticketFiles[1].map(item => item.fileName)).toEqual(['photo.png']);
    expect(readTicketDraft()).toBeUndefined();
  });

  it('creates no second ticket with a click that comes after the first one is stored', async () => {
    const { world } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/1'));
    const button = screen.queryByRole('button', { name: 'Submit ticket' });
    if (button) {
      await userEvent.click(button);
    }
    expect(world.db.tables.tickets).toHaveLength(1);
  });

  it('keeps the text when sending fails, and sends it once on the next try', async () => {
    const { world, session } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await fill();
    const create = jest.spyOn(session.services.tickets, 'create').mockRejectedValueOnce(new AppError('throttled', 'busy'));
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    expect(await screen.findByText(/The ticket could not be submitted/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('Printer is broken');
    expect(readTicketDraft()).toMatchObject({ title: 'Printer is broken', categoryId: NETWORK });
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(world.db.tables.tickets).toHaveLength(1));
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('uploads only the missing file again', async () => {
    const { container, world, session } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await fill();
    const files = ['one.txt', 'two.txt'].map(name => new File([name], name, { type: 'text/plain' }));
    await userEvent.upload(container.querySelector('input[type="file"]') as HTMLInputElement, files);
    const create = session.services.tickets.create.bind(session.services.tickets);
    jest.spyOn(session.services.tickets, 'create').mockImplementationOnce(async value => {
      const { ticket } = await create({ ...value, files: value.files?.slice(0, 1) });
      return { ticket, failedFiles: ['two.txt'] };
    });
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    expect(await screen.findByText('Ticket HD-1 was created without all files')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry upload' }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/1'));
    expect(world.db.tables.tickets).toHaveLength(1);
    expect(world.db.tables.ticketFiles[1].map(item => item.fileName)).toEqual(['one.txt', 'two.txt']);
  });

  it('restores the text after a reload and clears it only after a question', async () => {
    saveTicketDraft({ title: 'Half a text', descriptionHtml: '<p>x</p>', origin: 'user' });
    await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    expect(await screen.findByText(/Your unsent draft was restored/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('Half a text');
    await userEvent.click(screen.getByRole('button', { name: 'Clear form' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Clear form' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue(''));
    expect(readTicketDraft()).toBeUndefined();
  });

  it('shows the text of the assistant for checking, and asks before it replaces own text', async () => {
    saveTicketDraft({ title: 'From chat', descriptionHtml: '<p>chat</p>', categoryId: NETWORK, subCategoryId: VPN, priority: 'High', origin: 'assistant', aiAnswerText: 'Restart', aiSessionId: 's-1' });
    const { world } = await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    expect(await screen.findByText(/completed from your conversation with the assistant/)).toBeInTheDocument();
    expect(world.db.tables.tickets).toHaveLength(0);

    act(() => offerTicketDraft({
      title: 'Second text', descriptionHtml: '<p>chat 2</p>', categoryId: NETWORK, subCategoryId: VPN, origin: 'assistant'
    }));
    await userEvent.click(await screen.findByRole('button', { name: 'Keep draft' }));
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('From chat');
    expect(readTicketDraft()?.title).toBe('From chat');
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(world.db.tables.tickets).toHaveLength(1));
    expect(world.db.tables.tickets[0]).toMatchObject({ channel: 'Assistant', aiAnswerShown: true, aiAnswerText: 'Restart', priority: 'High' });
  });

  it('takes the text of the assistant into an empty form at once', async () => {
    await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new' }));
    await screen.findByRole('textbox', { name: /Subject/ });
    act(() => offerTicketDraft({ title: 'From chat', descriptionHtml: '<p>chat</p>', origin: 'assistant' }));
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('From chat');
    expect(screen.queryByText('Replace the draft?')).not.toBeInTheDocument();
  });

  it('works without categories', async () => {
    const world = createWorld({ people: Object.values(people) });
    await renderScreen(<NewTicketScreen />, requester({ world, path: '/tickets/new' }));
    await userEvent.type(await screen.findByRole('textbox', { name: /Subject/ }), 'Help');
    expect(screen.getByText(/No categories are configured/)).toBeInTheDocument();
    writeDescription('<p>Please</p>');
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(world.db.tables.tickets).toHaveLength(1));
  });
});

describe('Confirmation of a ticket raised by the helpdesk', () => {
  it('creates an own ticket once, without showing anything of the other one', async () => {
    const world = createWorld();
    await world.as('ana', 'agent').services.tickets.create(input('Secret text', { raisedFor: { email: people.rita.email, name: 'Rita' } }));
    await renderScreen(<NewTicketScreen />, requester({ world, path: '/tickets/new', query: { confirm: 'HD-1' } }));
    expect(await screen.findByRole('heading', { name: 'Confirm ticket HD-1' })).toBeInTheDocument();
    expect(screen.queryByText(/Secret text/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/2'));
    expect((await world.as('rita').services.tickets.confirmRaisedTicket('HD-1')).id).toBe(2);
    expect(world.db.tables.tickets).toHaveLength(2);
  });

  it.each(['ravi', 'rita'] as const)('tells %s how it ended after a staff browser has checked it', async name => {
    const world = createWorld();
    await world.as('ana', 'agent').services.tickets.create(input('Secret text', { raisedFor: { email: people.rita.email, name: 'Rita' } }));
    const { id } = await world.as(name).services.tickets.confirmRaisedTicket('HD-1');
    const show = (): ReturnType<typeof renderScreen> =>
      renderScreen(<RequesterTicketScreen />, requester({ world, person: name, path: `/tickets/${id}`, params: { id: String(id) } }));
    const { unmount } = await show();
    expect(await screen.findByText(/Ticket details are available after processing/)).toBeInTheDocument();
    unmount();

    world.clock.addHours(1);
    await world.as('sue').services.tickets.runStaffTasks();
    await show();
    if (name === 'rita') {
      expect(await screen.findByRole('heading', { level: 1, name: /Secret text/ })).toBeInTheDocument();
    } else {
      expect(await screen.findByText(/HD-1 could not be linked to your account/)).toBeInTheDocument();
      expect(screen.queryByText(/Secret text/)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/Ticket details are available after processing/)).not.toBeInTheDocument();
    expect(screen.queryAllByText(/could not be linked/)).toHaveLength(name === 'rita' ? 0 : 1);
  });

  it('refuses a link without a ticket number', async () => {
    await renderScreen(<NewTicketScreen />, requester({ path: '/tickets/new', query: { confirm: '<b>x</b>' } }));
    expect(await screen.findByRole('heading', { name: 'Invalid link' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
  });
});

describe('Own ticket', () => {
  const show = (world: ITestWorld, id: number | string = 1): ReturnType<typeof renderScreen> =>
    renderScreen(<RequesterTicketScreen />, requester({ world, path: `/tickets/${id}`, params: { id: String(id) } }));

  it('closes a resolved ticket with a rating', async () => {
    const world = createWorld();
    await resolve(world, (await raise(world, 'VPN')).id);
    const { container } = await show(world);
    expect(await screen.findByText(/Reopening is possible until Dec 19, 2026/)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm resolution' }));
    await userEvent.click(await screen.findByRole('radio', { name: '4 - Satisfied' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment' }), 'Quick help');
    await userEvent.click(screen.getByRole('button', { name: 'Close ticket' }));
    expect(await screen.findByText(/This ticket is closed\. Rating: 4 of 5\./)).toBeInTheDocument();
    expect(world.db.tables.tickets[0]).toMatchObject({ status: 'Closed', satisfactionScore: 4, satisfactionComment: 'Quick help' });
  });

  it('closes without a rating and stores no score, which can follow later', async () => {
    const world = createWorld();
    await resolve(world, (await raise(world, 'VPN')).id);
    await show(world);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm resolution' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Close ticket' }));
    await screen.findByText('This ticket is closed.');
    expect(world.db.tables.tickets[0].satisfactionScore).toBeUndefined();
    await userEvent.click(screen.getByRole('button', { name: 'Submit rating' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Submit rating' }));
    expect(await screen.findByText('Select a rating or enter a comment.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '5 - Very satisfied' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit rating' }));
    await waitFor(() => expect(world.db.tables.tickets[0].satisfactionScore).toBe(5));
  });

  it('reopens with a reason, for five days only', async () => {
    const world = createWorld();
    await resolve(world, (await raise(world, 'VPN')).id);
    const { unmount } = await show(world);
    await userEvent.click(await screen.findByRole('button', { name: 'Reopen' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    expect(await within(dialog).findByText(/Enter a reason/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox'), 'It stops again');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(world.db.tables.tickets[0]).toMatchObject({ status: 'New', reopenCount: 1 }));
    expect(world.db.tables.comments.map(comment => comment.html).join()).toContain('It stops again');
    unmount();

    await resolve(world, 1);
    world.clock.addHours(5 * 24 + 1);
    await show(world);
    expect(await screen.findByText(/The reopening period has expired/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
  });

  it('escalates only where the priority allows it', async () => {
    const world = createWorld();
    const ticket = await raise(world, 'VPN');
    const { requesterCanEscalate } = await world.as('sue').services.configuration.get('escalation');
    expect(requesterCanEscalate.High).toBe(true);
    const { unmount } = await show(world, ticket.id);
    await userEvent.click(await screen.findByRole('button', { name: 'Escalate' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Whole team waits');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Escalate' }));
    expect(await screen.findByText(/This ticket is escalated/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escalate' })).not.toBeInTheDocument();
    unmount();

    const other = await raise(world, 'Mouse', { priority: 'Low' });
    await world.as('sue', 'supervisor').services.configuration.set('escalation', { requesterCanEscalate: { ...requesterCanEscalate, Low: false }, rescheduleDays: 1 });
    await show(world, other.id);
    await screen.findByRole('heading', { level: 1, name: /Mouse/ });
    await waitFor(() => expect(screen.getByRole('button', { name: /^Pin/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Escalate' })).not.toBeInTheDocument();
  });

  it('suggests reopening after a reply that says it still fails, and does not reopen by itself', async () => {
    const world = createWorld();
    await resolve(world, (await raise(world, 'VPN')).id);
    await show(world);
    const editor = await screen.findByRole('textbox', { name: /reply/i });
    act(() => {
      editor.innerHTML = '<p>It is still not working</p>';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await userEvent.click(screen.getByRole('button', { name: /^Send/ }));
    expect(await screen.findByText(/Reopen the ticket if the issue persists/)).toBeInTheDocument();
    expect(world.db.tables.tickets[0].status).toBe('Resolved');
    expect(world.db.tables.comments).toHaveLength(1);
  });

  it('never shows a ticket of somebody else or an address that is no number', async () => {
    const world = createWorld();
    const foreign = await raise(world, 'Foreign', {}, 'ravi');
    const { unmount } = await show(world, foreign.id);
    await waitFor(() => expect(screen.queryByText(/Loading/)).not.toBeInTheDocument());
    expect(screen.queryByText(/Foreign/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escalate' })).not.toBeInTheDocument();
    unmount();
    await show(world, 'abc');
    expect(await screen.findByText('Invalid ticket address')).toBeInTheDocument();
  });

  it('never shows an internal note', async () => {
    const world = createWorld();
    await raise(world, 'VPN');
    const staff = world.as('ana', 'agent').services.tickets;
    await staff.addNote(1, { html: '<p>Caller is difficult</p>' });
    await staff.reply(1, { html: '<p>We look at it</p>' });
    await show(world);
    expect(await screen.findByText('We look at it')).toBeInTheDocument();
    expect(screen.queryByText(/Caller is difficult/)).not.toBeInTheDocument();
  });
});
