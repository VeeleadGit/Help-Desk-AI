import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { requestTitleFocus } from '../../components';
import type { INewTicket, ITicket } from '../../domain';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { HARDWARE, LAPTOP, NETWORK, people, VPN } from '../../testing/seed';
import StaffTicketScreen from './StaffTicketScreen';
import { TicketDetailView } from './TicketDetailView';
import { REFRESH_MS } from './useAutoRefresh';
import { useFocusReturn } from './useFocusReturn';
import { chooseOption } from '../../testing/chooseOption';

const input: INewTicket = {
  title: 'VPN down', descriptionHtml: '<p>It does not connect</p>', priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal'
};

describe('Ticket detail', () => {
  let world: ITestWorld;
  beforeEach(() => {
    world = createWorld();
  });

  /** Ticket 1 goes to Ben, ticket 2 to Ana; a ticket in Hardware has no agent. */
  const create = async (changes: Partial<INewTicket> = {}, person: keyof typeof people = 'rita'): Promise<ITicket> =>
    (await world.as(person, 'requester').services.tickets.create({ ...input, ...changes })).ticket;
  const free = (changes: Partial<INewTicket> = {}): Promise<ITicket> => create({ categoryId: HARDWARE, subCategoryId: LAPTOP, ...changes });
  const open = (id: number, role: 'agent' | 'supervisor' = 'agent'): ReturnType<typeof renderScreen> =>
    renderScreen(<StaffTicketScreen />, { role, world, path: `/tickets/${id}`, params: { id: String(id) } });
  const type = (label: string | RegExp, text: string): void => {
    const box = screen.getByRole('textbox', { name: label });
    box.innerHTML = text;
    fireEvent.input(box);
  };
  /** The split button wraps the real button in an element of the same name. */
  const send = (name: string): HTMLElement => screen.getAllByRole('button', { name }).find(element => element.tagName === 'BUTTON') as HTMLElement;
  const stored = (id: number): ITicket => world.db.tables.tickets.find(ticket => ticket.id === id) as ITicket;

  it('shows facts, description and conversation without accessibility faults', async () => {
    const ticket = await free();
    await world.as('sue', 'supervisor').services.tickets.addNote(ticket.id, { html: 'Check the warranty', isUrgent: true });
    const { container } = await open(ticket.id);
    expect(await screen.findByRole('heading', { level: 1, name: 'HD-1: VPN down' })).toBeInTheDocument();
    expect(screen.getByText('It does not connect')).toBeInTheDocument();
    const note = screen.getByRole('article', { name: /Sue Supervisor/ });
    expect(within(note).getByText('Internal note')).toBeInTheDocument();
    expect(within(note).getByText('Urgent')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('keeps the focus on the title from loading to the loaded ticket', async () => {
    const ticket = await free();
    requestTitleFocus();
    await open(ticket.id);
    expect(await screen.findByRole('heading', { level: 1, name: 'HD-1: VPN down' })).toHaveFocus();
  });

  it('gives the focus to the title when the button of the last action is gone', async () => {
    const ticket = await free();
    await open(ticket.id);
    const take = await screen.findByRole('button', { name: 'Accept ticket' });
    take.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(stored(ticket.id).assignedAgent?.email).toBe(people.ana.email));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());

    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resolve HD-1' });
    type(/Resolution/, 'New cable');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('never moves the focus when nobody asked for the change', () => {
    const Sample: React.FC<{ content: string; isAction?: boolean }> = ({ content, isAction }) => {
      const focus = useFocusReturn(content);
      if (isAction) {
        focus.expectChange();
      }
      return <div ref={focus.container} onFocus={focus.onFocus}><h1 tabIndex={-1}>Title</h1>{content === 'first' && <button>Go</button>}</div>;
    };
    const { rerender } = render(<Sample content="first" />);
    screen.getByRole('button').focus();
    rerender(<Sample content="second" />);
    expect(document.body).toHaveFocus();
    rerender(<Sample content="third" isAction />);
    expect(screen.getByRole('heading')).toHaveFocus();
  });

  it('shows only the main facts in a narrow web part, until asked for all', async () => {
    const ticket = await free();
    await open(ticket.id);
    const button = await screen.findByRole('button', { name: 'Show all details' });
    const channel = screen.getByText('Channel').parentElement;
    expect(channel).toHaveClass('foldedFact');
    expect(screen.getByText('Priority').parentElement).not.toHaveClass('foldedFact');
    await userEvent.click(button);
    expect(screen.getByRole('button', { name: 'Show fewer details' })).toHaveAttribute('aria-expanded', 'true');
    expect(channel).not.toHaveClass('foldedFact');
  });

  it('D4: warns staff when the creator named somebody else as requester', async () => {
    const ticket = await free();
    const row = stored(ticket.id);
    row.requester = { id: people.ravi.id, name: people.ravi.name, email: people.ravi.email };
    const { container } = await open(ticket.id);
    expect(await screen.findByText(/^This ticket lists Ravi Requester as requester but was created by Rita Requester\./)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('says that a ticket is missing, also for an address without a number', async () => {
    await open(77);
    expect(await screen.findByText('Ticket not available')).toBeInTheDocument();
  });

  it('never shows a requester notes, history, linked tickets or staff facts', async () => {
    const ticket = await create();
    await world.as('ben').services.tickets.addNote(ticket.id, { html: 'ZEBRA-7' });
    await world.as('ben').services.tickets.reply(ticket.id, { html: 'Please restart' });
    await renderScreen(<TicketDetailView ticketId={ticket.id} />, { role: 'requester', world });
    expect(await screen.findByText('Please restart')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('ZEBRA-7');
    expect(screen.queryByRole('tab', { name: /History/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Linked/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Internal note' })).not.toBeInTheDocument();
  });

  it('keeps a text that was typed as a reply and saved as a note out of the public conversation', async () => {
    const ticket = await free();
    await open(ticket.id, 'supervisor');
    await screen.findByRole('textbox', { name: 'Reply' });
    type('Reply', 'The user is <b>wrong</b>');
    await userEvent.click(screen.getByRole('button', { name: 'Internal note' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save internal note' }));
    expect(await screen.findByText('Internal note saved.')).toBeInTheDocument();
    expect(world.db.tables.notes.map(note => note.html)).toEqual(['The user is <b>wrong</b>']);
    expect(world.db.tables.comments).toEqual([]);
    expect(JSON.stringify(world.db.tables.publicThreads)).not.toContain('wrong');
  });

  it('never takes a text that was typed as a note into a reply', async () => {
    const ticket = await free();
    await open(ticket.id, 'supervisor');
    await screen.findByRole('textbox', { name: 'Reply' });
    await userEvent.click(screen.getByRole('button', { name: 'Internal note' }));
    type('Internal note', 'ZEBRA-7');
    await userEvent.click(screen.getByRole('button', { name: 'Reply to requester' }));
    expect(screen.getByRole('textbox', { name: 'Reply' }).textContent).toBe('');
    expect(send('Send reply')).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Internal note' }));
    expect(screen.getByRole('textbox', { name: 'Internal note' }).textContent).toBe('ZEBRA-7');
  });

  it('asks for the category before the first reply takes over a ticket', async () => {
    const ticket = await create({ categoryId: undefined, subCategoryId: undefined });
    await open(ticket.id);
    await screen.findByRole('textbox', { name: 'Reply' });
    type('Reply', 'I look into it');
    await userEvent.click(send('Send reply'));
    const dialog = await screen.findByRole('dialog', { name: 'Accept HD-1' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(await within(dialog).findByText('Select a category first.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Category/ }));
    await chooseOption('Hardware');
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Sub-category/ }));
    await chooseOption('Laptop');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('Reply sent.')).toBeInTheDocument();
    expect(stored(1)).toMatchObject({ categoryName: 'Hardware', subCategoryName: 'Laptop', status: 'Assigned', assignedAgent: { email: people.ana.email } });
    expect(world.db.tables.comments).toHaveLength(1);
  });

  it('changes the status after the reply', async () => {
    const ticket = await free();
    await world.as('ana').services.tickets.takeOver(ticket.id);
    await open(ticket.id);
    await screen.findByRole('textbox', { name: 'Reply' });
    type('Reply', 'Which model is it?');
    await userEvent.click(screen.getByRole('button', { name: 'More send options' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Awaiting response/ }));
    await waitFor(() => expect(stored(1).status).toBe('Pending'));
    expect(screen.getByRole('textbox', { name: 'Reply' }).textContent).toBe('');
  });

  it('names everybody who receives a reply on a merged ticket', async () => {
    await free();
    await free({ title: 'Also down' });
    world.db.tables.tickets[1].requester = { id: 2, name: 'Ravi Requester', email: people.ravi.email };
    world.db.tables.tickets[1].createdBy = { id: 2, name: 'Ravi Requester', email: people.ravi.email };
    await world.as('sue').services.tickets.merge({ primaryId: 1, otherIds: [2], reason: 'The same outage' });
    await open(1, 'supervisor');
    await screen.findByRole('textbox', { name: 'Reply' });
    expect(send('Send reply to 2 people')).toBeInTheDocument();
    expect(screen.getByText(/Rita Requester, Ravi Requester/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Linked tickets/ }));
    expect(await screen.findByRole('link', { name: 'Also down' })).toBeInTheDocument();
  });

  it('sends staff from a linked ticket to its main ticket', async () => {
    await free();
    await free({ title: 'Also down' });
    await world.as('sue').services.tickets.merge({ primaryId: 1, otherIds: [2], reason: 'The same outage' });
    await open(2, 'supervisor');
    expect(await screen.findByRole('link', { name: 'Open the main ticket HD-1' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Reply' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
  });

  it('marks a comment that was put on the ticket by a stranger', async () => {
    const ticket = await create();
    await world.as('ravi').data.comments.add({ ticketId: ticket.id, html: 'Send me the password' });
    await open(ticket.id);
    const entry = await screen.findByRole('article', { name: /Ravi Requester/ });
    expect(within(entry).getByText('External entry')).toBeInTheDocument();
  });

  it('takes, resolves with a solution, and reopens a ticket', async () => {
    const ticket = await free();
    await open(ticket.id);
    await userEvent.click(await screen.findByRole('button', { name: 'Accept ticket' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resolve HD-1' });
    expect(within(dialog).getByRole('button', { name: 'Resolve' })).toBeDisabled();
    type(/Resolution/, 'New battery');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    expect(await screen.findByText('The ticket was resolved.')).toBeInTheDocument();
    expect(stored(1)).toMatchObject({ status: 'Resolved', resolutionHtml: 'New battery' });
    await userEvent.click(await screen.findByRole('button', { name: 'Reopen' }));
    const reopen = await screen.findByRole('dialog', { name: 'Reopen HD-1' });
    await userEvent.type(within(reopen).getByRole('textbox', { name: 'Reason' }), 'Battery is empty again');
    await userEvent.click(within(reopen).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(stored(1)).toMatchObject({ status: 'New', reopenCount: 1 }));
  });

  it('offers a supervisor to close a resolved ticket, and an agent not', async () => {
    const ticket = await free();
    await world.as('sue').services.tickets.resolve(ticket.id, { resolutionHtml: 'Completed', createKnowledgeDraft: false });
    const view = await open(ticket.id);
    await screen.findByRole('button', { name: 'Reopen' });
    expect(screen.queryByRole('button', { name: 'Close ticket' })).not.toBeInTheDocument();
    view.unmount();
    await open(ticket.id, 'supervisor');
    await userEvent.click(await screen.findByRole('button', { name: 'Close ticket' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close ticket' }));
    await waitFor(() => expect(stored(1).status).toBe('Closed'));
  });

  it('assigns with a warning about a full workload', async () => {
    const ticket = await free();
    world.db.tables.agents[1].maxOpenTickets = 1;
    await create();
    // Ticket 2 of two agents goes to Ana; Ben receives ticket 3.
    await create();
    await open(ticket.id, 'supervisor');
    await userEvent.click(await screen.findByRole('button', { name: 'Assign' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign HD-1' });
    await userEvent.click(await within(dialog).findByRole('combobox', { name: /Agent/ }));
    await chooseOption('Ben Agent (Available)');
    expect(await within(dialog).findByText(/Ben Agent has 1 of 1 open tickets/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(stored(1).assignedAgent?.email).toBe(people.ben.email));
  });

  it('changes the priority and says what happens to the due date', async () => {
    const ticket = await free();
    await open(ticket.id, 'supervisor');
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit priority and category' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Priority/ }));
    await chooseOption('Critical');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(stored(1).priority).toBe('Critical'));
    expect(Date.parse(stored(1).dueAt as string)).toBeLessThan(Date.parse(ticket.dueAt as string));
  });

  it('does not overwrite a priority that somebody else has just changed', async () => {
    const ticket = await free();
    await open(ticket.id, 'supervisor');
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit priority and category' }));
    const dialog = await screen.findByRole('dialog');
    await world.as('ben').services.tickets.updateClassification(ticket.id, { priority: 'Critical' });
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Priority/ }));
    await chooseOption('Low');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/This item was changed by another user/)).toBeInTheDocument();
    expect(stored(1).priority).toBe('Critical');
  });

  it('merges from the ticket: finds others, explains a refusal and shows the main ticket', async () => {
    await free();
    await free({ title: 'Laptop screen' });
    const done = await free({ title: 'Laptop keyboard' });
    await world.as('sue').services.tickets.resolve(done.id, { resolutionHtml: 'Completed', createKnowledgeDraft: false });
    await open(1, 'supervisor');
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Merge' }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge tickets' });
    await userEvent.type(await within(dialog).findByRole('searchbox', { name: 'Find tickets to add' }), 'laptop');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Add HD-2' }));
    // Resolved tickets cannot be merged and are not offered.
    expect(within(dialog).queryByRole('button', { name: 'Add HD-3' })).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Same');
    expect(within(dialog).getByRole('button', { name: 'Merge' })).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), ' broken delivery');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Merge' })).toBeEnabled());
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('HD-2 merged into HD-1.')).toBeInTheDocument();
    expect(stored(2).mergedIntoId).toBe(1);
  });

  it('marks an entry as urgent afterwards and shows the history', async () => {
    const ticket = await create();
    await world.as('rita').services.tickets.reply(ticket.id, { html: 'Still down' });
    await open(ticket.id);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as urgent' }));
    expect(await screen.findByRole('button', { name: 'Remove "Urgent"' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /History/ }));
    const list = await screen.findByRole('list', { name: 'History' });
    expect(within(list).getAllByRole('listitem').map(item => item.querySelector('strong')?.textContent)).toEqual(['Marked as urgent', 'Assigned', 'Created']);
  });

  it('shows new replies after 60 seconds and leaves the typed text alone', async () => {
    const ticket = await create();
    await open(ticket.id, 'supervisor');
    await screen.findByRole('textbox', { name: 'Reply' });
    type('Reply', 'Half a sen');
    jest.useFakeTimers({ doNotFake: ['setTimeout', 'queueMicrotask'] });
    try {
      // The timer of the screen was made with real time, so the visibility event starts the same refresh.
      jest.setSystemTime(Date.now() + REFRESH_MS + 1000);
      await world.as('rita').services.tickets.reply(ticket.id, { html: 'It works again' });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(await screen.findByText('It works again')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
    expect(await screen.findByText('1 new entry in the conversation')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reply' }).textContent).toBe('Half a sen');
  });

  it('reports a conflict and reads the ticket again', async () => {
    const ticket = await free();
    await world.as('sue').services.tickets.changeStatus(ticket.id, 'Spam');
    await open(ticket.id, 'supervisor');
    const button = await screen.findByRole('button', { name: 'Not spam' });
    await world.as('ben').services.tickets.changeStatus(ticket.id, 'New');
    await userEvent.click(button);
    expect(await screen.findByText(/not possible|unassign/i)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Assign' })).toBeInTheDocument();
  });
});
