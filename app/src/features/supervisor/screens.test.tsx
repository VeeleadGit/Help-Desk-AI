// A plain copy of the module, so that a test can replace `downloadText`.
jest.mock('../../components', () => ({ __esModule: true, ...jest.requireActual('../../components') }));

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import * as components from '../../components';
import { AppError } from '../../domain';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { type IRenderOptions, renderScreen } from '../../testing/renderScreen';
import AgentReportScreen from './AgentReportScreen';
import AuditScreen from './AuditScreen';
import DueDatesScreen from './DueDatesScreen';
import ReportsScreen from './ReportsScreen';
import TodayScreen from './TodayScreen';
import { supervisorRoutes } from './routes';
import { assistantSessions, makeTicket, supervisorSeed } from './testData';
import { chooseOption } from '../../testing/chooseOption';
import { mockNarrowScreen } from '../../testing/narrowScreen';

jest.setTimeout(30000);

type Open = ReturnType<typeof renderScreen>;
const open = (element: React.ReactElement, path: string, options: Partial<IRenderOptions> = {}): Open =>
  renderScreen(element, { role: 'supervisor', path, world: createWorld(supervisorSeed()), ...options });

/** The card with this label. */
const card = (label: string): HTMLElement => screen.getAllByText(label)
  .map(element => element.closest('.card')).find(Boolean) as HTMLElement;
const rowOf = (name: string | RegExp): HTMLElement => {
  // A ticket cell holds the number, the title and the requester.
  const wanted = typeof name === 'string' && /^HD-\d+$/.test(name) ? new RegExp(`^${name}\\b`) : name;
  return screen.getByRole('rowheader', { name: wanted }).closest('tr') as HTMLElement;
};
const numbersIn = (cells: HTMLElement[]): (string | undefined)[] => cells.map(cell => /HD-\d+/.exec(cell.textContent ?? '')?.[0]);
/** Works like a user: opens the list and chooses. */
const choose = async (label: string | RegExp, option: string): Promise<void> => {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await chooseOption(option);
};
const query = (): URLSearchParams => new URLSearchParams(window.location.hash.split('?')[1] ?? '');

let saved: { name: string; text: string }[] = [];
beforeEach(() => {
  saved = [];
  jest.spyOn(components, 'downloadText').mockImplementation((name, text) => {
    saved.push({ name, text });
  });
});

describe('today', () => {
  it('shows what needs a decision, links to the lists, and has no accessibility faults', async () => {
    const { container } = await open(<TodayScreen />, '/dashboard');
    expect(await screen.findAllByText('Open tickets')).not.toHaveLength(0);
    expect(card('Open tickets')).toHaveTextContent('5');
    expect(card('Unassigned')).toHaveTextContent('1');
    expect(card('Unassigned')).toHaveAttribute('href', '#/supervisor/tickets?queue=unassigned');
    expect(card('Overdue')).toHaveTextContent('1');
    expect(card('Overdue')).toHaveAttribute('href', '#/supervisor/tickets?queue=breached');
    const first = await screen.findByRole('table', { name: 'Priority tickets' });
    expect(numbersIn(within(first).getAllByRole('rowheader'))).toEqual(['HD-1', 'HD-2']);
    await waitFor(() => expect(screen.getByRole('link', { name: /Awaiting requester response/ })).toHaveTextContent('2'));
    expect(screen.getByRole('list', { name: 'Team activity' })).toHaveTextContent('Ana Agent');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('puts an escalated ticket first, also when it is not late', async () => {
    const world = createWorld(supervisorSeed());
    const late = world.db.tables.tickets.find(ticket => ticket.id === 1);
    world.db.tables.tickets.push({ ...late!, id: 900, number: 'HD-900', status: 'Escalated', isEscalated: true, dueAt: '2099-01-01T10:00:00Z' });
    await open(<TodayScreen />, '/dashboard', { world });
    const first = await screen.findByRole('table', { name: 'Priority tickets' });
    expect(numbersIn(within(first).getAllByRole('rowheader'))).toEqual(['HD-900', 'HD-1', 'HD-2']);
    expect(screen.queryByText('No items require action.')).not.toBeInTheDocument();
  });

  it('shows an error, and the figures after "Try again"', async () => {
    const world = createWorld(supervisorSeed());
    const { session } = await open(<div />, '/dashboard', { world });
    jest.spyOn(Object.getPrototypeOf(session.services.reports), 'getDashboard').mockRejectedValueOnce(new AppError('offline', ''));
    await open(<TodayScreen />, '/dashboard', { world });
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByText('Open tickets')).not.toHaveLength(0);
  });

  it('says when stored settings are damaged', async () => {
    const world = createWorld(supervisorSeed());
    world.db.tables.settings.sla_targets = { Critical: -1 } as never;
    await open(<TodayScreen />, '/dashboard', { world });
    expect(await screen.findByText(/Some settings could not be read/)).toHaveTextContent('sla_targets');
  });

  it('refuses people who do not work as supervisor', async () => {
    await open(<TodayScreen />, '/dashboard', { role: 'agent' });
    expect(await screen.findAllByText(/Your role does not permit this action/)).not.toHaveLength(0);
    expect(screen.queryByText('Open tickets')).not.toBeInTheDocument();
  });
});

describe('reports', () => {
  it('sums up the period in four figures, with the team and the weeks, without accessibility faults', async () => {
    const { container } = await open(<ReportsScreen />, '/analytics', { query: { period: 'thisMonth' } });
    expect(await screen.findByRole('table', { name: 'Completed tickets by agent' })).toHaveTextContent('Ana Agent');
    expect(card('Completed')).toHaveTextContent('3');
    expect(screen.getByRole('heading', { name: 'SLA compliance' }).closest('section')).toHaveTextContent('67%');
    expect(screen.getByRole('heading', { name: 'Weekly trend' })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'New tickets by category' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('exports the tickets created in the period, without linked ones', async () => {
    await open(<ReportsScreen />, '/analytics', { query: { period: 'thisMonth' } });
    await screen.findByRole('table', { name: 'Completed tickets by agent' });
    await userEvent.click(screen.getByRole('button', { name: 'Export tickets' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    const numbers = saved[0].text.split('\r\n').slice(1, -1).map(line => line.split(',')[0]).sort();
    expect(numbers).toEqual(['HD-1', 'HD-10', 'HD-2', 'HD-3', 'HD-4', 'HD-5', 'HD-7', 'HD-8']);
  });
});

describe('agent performance', () => {
  it('shows work now and work done in the period, and hides people who left until asked', async () => {
    const { container } = await open(<ReportsScreen />, '/analytics', { query: { tab: 'agents', period: 'thisMonth' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Table' }));
    await screen.findByRole('table', { name: 'Agent performance' });
    const cells = (name: RegExp): (string | null)[] => within(rowOf(name)).getAllByRole('cell').map(cell => cell.textContent);
    // Workload, open, not started, in progress, waiting, overdue | new, finished, within and out of TAT, met, solve, with agent, score, reopened.
    expect(cells(/Ana Agent/)).toEqual(['Available', '2 of 10 (20%)', '1', '0', '1', '1', '2', '1', '1', '0', '100%', '2 h', '17 h', '5', '0']);
    expect(cells(/Ben Agent/)).toEqual(['Available', '2 of 10 (20%)', '0', '1', '1', '0', '3', '1', '0', '1', '0%', '18 h', '-', '3', '1']);
    expect(screen.queryByText('Fay Former')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show inactive agents' }));
    expect(await screen.findByText('Fay Former')).toBeInTheDocument();
    expect(card('Completed')).toHaveTextContent('3');
    // One open ticket has no agent: these cards leave it out and say so.
    expect(card('Open tickets')).toHaveTextContent('4');
    expect(screen.getByText(/Unassigned tickets are excluded/)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('sorts, searches, exports what is shown, and never puts names into the address', async () => {
    await open(<ReportsScreen />, '/analytics', { query: { tab: 'agents', period: 'thisMonth' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Table' }));
    await screen.findByRole('table', { name: 'Agent performance' });
    await userEvent.click(screen.getByRole('button', { name: 'SLA met' }));
    expect(screen.getAllByRole('rowheader').map(cell => cell.textContent)).toEqual(['Ben AgentAvailable', 'Ana AgentAvailable']);
    await userEvent.type(screen.getByRole('searchbox'), 'ana');
    expect(screen.getAllByRole('rowheader')).toHaveLength(1);
    expect(window.location.hash.split('?')[1]?.toLowerCase() ?? '').not.toContain('ana');
    await userEvent.click(screen.getByRole('button', { name: 'Export to CSV' }));
    await waitFor(() => expect(saved[0]?.name).toBe('agents.csv'));
    expect(saved[0].text).toContain('Ana Agent');
    expect(saved[0].text).not.toContain('Ben Agent');
  });
});

describe('due dates', () => {
  const start = async (world: ITestWorld, options: Partial<IRenderOptions> = {}): Promise<void> => {
    await open(<DueDatesScreen />, '/due-dates', { world, ...options });
    await screen.findByRole('button', { name: 'Overdue 1' });
  };

  it('separates overdue and due soon, and filters', async () => {
    const world = createWorld(supervisorSeed());
    await start(world);
    expect(rowOf('HD-1')).toHaveTextContent('30 min overdue');
    await userEvent.click(screen.getByRole('button', { name: 'Due soon 1' }));
    expect(rowOf('HD-2')).toHaveTextContent('30 min remaining');
    await userEvent.type(screen.getByRole('searchbox'), 'ana');
    expect(await screen.findByText('No results')).toBeInTheDocument();
  });

  it('escalates once, with a reason as internal note, and then shows until when', async () => {
    const world = createWorld(supervisorSeed());
    await start(world);
    await userEvent.click(screen.getByRole('button', { name: 'Escalate HD-1' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason (optional)' }), 'Many people are blocked');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Escalate' }));
    expect(await screen.findByText(/HD-1 was escalated/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Overdue 0' })).toBeInTheDocument();
    expect(world.db.tables.tickets[0]).toMatchObject({ status: 'Escalated', isEscalated: true, dueAt: '2026-12-15T10:00:00.000Z' });
    expect(world.db.tables.notes[0].html).toContain('Many people are blocked');
    // 90% of the new time is used: the ticket is due soon, but a second escalation has to wait.
    world.clock.addHours(23);
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Due soon 1' }));
    expect(rowOf('HD-1')).toHaveTextContent(/Escalated until/);
    expect(screen.queryByRole('button', { name: 'Escalate HD-1' })).not.toBeInTheDocument();
  });

  it('reminds and closes only after confirmation, and closes only tickets whose time is over', async () => {
    const world = createWorld(supervisorSeed());
    await start(world, { query: { tab: 'waiting' } });
    expect(await screen.findByRole('button', { name: 'Awaiting response 2' })).toBeInTheDocument();
    expect(rowOf('HD-3')).toHaveTextContent('Close');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select HD-4' }));
    expect(screen.getByRole('button', { name: 'Close selected' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Send reminder' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send reminder' }));
    await waitFor(() => expect(world.db.tables.comments.map(item => item.ticketId)).toEqual([4]));

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select all rows on this page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close selected' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: /Close 1 ticket\?/ })).getByRole('button', { name: 'Close selected' }));
    await waitFor(() => expect(world.db.tables.tickets.map(ticket => ticket.status).slice(2, 4)).toEqual(['Closed', 'Pending']));
    expect(await screen.findByRole('button', { name: 'Awaiting response 1' })).toBeInTheDocument();
  });

  it('names each ticket that could not be changed and keeps it selected', async () => {
    const world = createWorld(supervisorSeed());
    await start(world, { query: { tab: 'waiting' } });
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select HD-3' }));
    // Somebody else gets an answer in the meantime.
    world.db.tables.tickets[2].status = 'InProgress';
    await userEvent.click(screen.getByRole('button', { name: 'Close selected' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close selected' }));
    expect(await screen.findByText('HD-3: The ticket is not awaiting a response.')).toBeInTheDocument();
    expect(world.db.tables.tickets[2].status).toBe('InProgress');
  });

  it('shows more than one page without freezing, and no violation of accessibility rules', async () => {
    const seed = supervisorSeed();
    seed.tickets = Array.from({ length: 120 }, (_value, index) =>
      makeTicket(index + 1, { status: 'Assigned', createdAt: '2026-12-01T09:00:00Z', dueAt: '2026-12-02T09:00:00Z' }));
    const { container } = await open(<DueDatesScreen />, '/due-dates', { world: createWorld(seed) });
    await screen.findByRole('button', { name: 'Overdue 120' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(50);
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getAllByRole('rowheader')).toHaveLength(20);
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('agent reports', () => {
  it('starts with the whole team, including people who left', async () => {
    const { container } = await open(<AgentReportScreen />, '/reports');
    expect(await screen.findByText('Completed in period')).toBeInTheDocument();
    expect(card('Completed in period')).toHaveTextContent('3');
    expect(card('SLA met')).toHaveTextContent('67%');
    // Ticket 5 has no agent. The cards count it, as the dashboard and the bars below do, and say so.
    expect(card('Currently open').textContent).toBe('5Currently opennow, 1 unassigned');
    expect(card('Created in period').textContent).toBe('7Created in period1 unassigned');
    expect(card('Overdue').textContent).toBe('1Overduenow');
    expect(card('Reopened').textContent).toBe('1Reopenedin the period');
    const sumOf = (name: string): number => within(screen.getByRole('table', { name })).getAllByRole('row')
      .reduce((sum, cell) => sum + Number(/(\d+) \(/.exec(cell.textContent ?? '')?.[1] ?? 0), 0);
    expect([sumOf('New tickets by category'), sumOf('New tickets by priority')]).toEqual([7, 7]);
    // Scores 5 and 3; the ticket without a score does not count as 0.
    expect(card('Satisfaction (1 to 5)')).toHaveTextContent('4');
    expect(card('Satisfaction (1 to 5)')).toHaveTextContent('2 responses');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('compares one agent with the team and lists feedback and open tickets', async () => {
    await open(<AgentReportScreen />, '/reports', { query: { agent: '3' } });
    const comparison = await screen.findByRole('table', { name: 'Comparison with team' });
    expect(card('Currently open').textContent).toBe('2Currently open2 of 10 (20%)');
    expect(card('Created in period').textContent).toBe('2Created in period');
    expect(within(comparison).getByRole('columnheader', { name: 'Ana Agent' })).toBeInTheDocument();
    expect(within(comparison).getByRole('row', { name: /SLA met/ })).toHaveTextContent('100%67%');
    expect(screen.getByText('Great help')).toBeInTheDocument();
    const tickets = await screen.findByRole('table', { name: 'Open tickets' });
    // The linked ticket 9 is a copy and stays out.
    expect(numbersIn(within(tickets).getAllByRole('rowheader'))).toEqual(['HD-3', 'HD-1']);
    await userEvent.click(screen.getByRole('button', { name: 'Export tickets' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].text.split('\r\n').slice(1, -1).map(line => line.split(',')[0])).toEqual(['HD-3', 'HD-1']);
  });

  it('says when the agent in the address does not exist', async () => {
    await open(<AgentReportScreen />, '/reports', { query: { agent: '777' } });
    expect(await screen.findByText(/Agent not found/)).toBeInTheDocument();
  });
});

describe('analytics', () => {
  it('shows months whose parts add up, on-time shares by month, and the period figures', async () => {
    const { container } = await open(<ReportsScreen />, '/analytics', { query: { tab: 'tickets', period: 'thisMonth' } });
    const months = await screen.findByRole('table', { name: 'Tickets by creation month' });
    const cells = (table: HTMLElement, name: RegExp): (string | null)[] => within(within(table).getByRole('row', { name })).getAllByRole('cell').map(cell => cell.textContent);
    // Total, finished, open, overdue.
    expect(cells(months, /Dec 2026/)).toEqual(['7', '2', '4', '1']);
    expect(cells(months, /Nov 2026/)).toEqual(['1', '1', '0', '0']);
    const onTime = screen.getByRole('table', { name: 'SLA met by month' });
    expect(cells(onTime, /Dec 2026/)).toEqual(['67%']);
    // No finished ticket is "no data", not 0%.
    expect(cells(onTime, /Nov 2026/)).toEqual(['-']);
    expect((await axe(container)).violations).toEqual([]);
    await choose(/^Breakdown/, 'New tickets by channel');
    expect(within(await screen.findByRole('table', { name: 'New tickets by channel' })).getByRole('row', { name: /Assistant/ })).toHaveTextContent('1 (14%)');
  });

  it('counts the assistant honestly: definition, small numbers, abandoned conversations', async () => {
    const world = createWorld({ ...supervisorSeed(), aiSessions: assistantSessions() });
    const { container } = await open(<ReportsScreen />, '/analytics', { world, query: { tab: 'assistant' } });
    const outcomes = await screen.findByRole('table', { name: 'Conversation outcomes' });
    const deflection = screen.getByText('4 of 10 conversations').parentElement as HTMLElement;
    expect(deflection).toHaveTextContent('40%');
    expect(within(outcomes).getByRole('row', { name: /No response for more than 24 hours/ })).toHaveTextContent('1 (10%)');
    expect(screen.getByText(/divided by all conversations in the period/)).toBeInTheDocument();
    expect(screen.getByText(/It does not verify the accuracy of answers/)).toBeInTheDocument();
    expect(await screen.findByText('10 conversations. Insufficient data for a reliable percentage.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    const review = await screen.findByRole('table', { name: 'Conversations to review' });
    expect(within(review).getAllByRole('rowheader')).toHaveLength(2);
    expect(within(review).getAllByText('Not stored')).toHaveLength(2);
    expect(within(review).queryByText(/Rita/)).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('says "no conversations" instead of 0%', async () => {
    await open(<ReportsScreen />, '/analytics', { query: { tab: 'assistant' } });
    expect(await screen.findByText('No conversations in this period')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('checks chosen dates and keeps the last valid figures', async () => {
    await open(<ReportsScreen />, '/analytics', { query: { tab: 'tickets', period: 'thisMonth' } });
    await screen.findByRole('table', { name: 'Tickets by creation month' });
    await choose(/Period/, 'Custom range');
    await waitFor(() => expect(query().get('from')).toBe('2026-12-01'));
    const from = screen.getByLabelText('From');
    await userEvent.clear(from);
    expect(await screen.findByText('The start date must not be later than the end date.')).toBeInTheDocument();
    expect(card('SLA met')).toHaveTextContent('67%');
  });
});

describe('audit log', () => {
  const entries = (): HTMLElement[] => within(screen.getByRole('group', { name: 'Audit log' })).getAllByRole('listitem');

  it('filters by area, action and ticket, and links to the item', async () => {
    const { container } = await open(<AuditScreen />, '/audit');
    const titles = (): (string | null)[] => entries().map(item => item.querySelector('.activitySubject')?.textContent ?? null);
    await waitFor(() => expect(titles()).toEqual(['HD-1', 'sla_days', 'VPN guide', 'HD-1']));
    expect(screen.getAllByRole('link', { name: 'HD-1' })[0]).toHaveAttribute('href', '#/supervisor/tickets/1?from=audit');
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    await choose(/Area/, 'Articles');
    await waitFor(() => expect(titles()).toEqual(['VPN guide']));
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(titles()).toHaveLength(4));
    await userEvent.type(screen.getByRole('textbox', { name: 'Ticket number' }), 'HD-1');
    await waitFor(() => expect(titles()).toEqual(['HD-1', 'HD-1']));
    await userEvent.type(screen.getByRole('textbox', { name: 'Ticket number' }), 'x');
    expect(await screen.findByText('Enter a number such as HD-12.')).toBeInTheDocument();
  });

  it('still says what changed on a narrow screen', async () => {
    const { restore } = mockNarrowScreen(true);
    try {
      const { container } = await open(<AuditScreen />, '/audit');
      await screen.findByText('VPN guide');
      expect(entries().find(item => /VPN guide/.test(item.textContent ?? ''))).toHaveTextContent(/In Review.*Published/);
      expect(entries().filter(item => /HD-1/.test(item.textContent ?? ''))[1]).toHaveTextContent('Source: Portal.');
      expect((await axe(container)).violations).toEqual([]);
    } finally {
      restore();
    }
  });

  it('shows old entries of one ticket when it is opened with a ticket number', async () => {
    await open(<AuditScreen />, '/audit', { query: { ticket: '90' } });
    expect(await screen.findByRole('link', { name: 'HD-90' })).toBeInTheDocument();
  });

  it('names a change of status as on the ticket, and keeps only what was written about it', async () => {
    const world = createWorld(supervisorSeed());
    const row = world.db.tables.audit.find(entry => entry.ticketId === 1)!;
    world.db.tables.audit.push({ ...row, id: 901, action: 'StatusChanged', oldValue: 'Pending', newValue: 'Resolved', details: 'Status changed from Pending to Resolved. New toner' });
    await open(<AuditScreen />, '/audit', { world });
    await screen.findByText('New toner');
    const entry = entries().find(item => /New toner/.test(item.textContent ?? ''));
    expect(entry).toHaveTextContent(/Awaiting response.*Resolved/);
    expect(entry).not.toHaveTextContent('Pending');
  });

  it('exports with the same filters, without formulas, and warns when the file is not complete', async () => {
    const { session } = await open(<AuditScreen />, '/audit', { query: { source: 'configuration' } });
    await screen.findByText('sla_days');
    await userEvent.click(screen.getByRole('button', { name: 'Export to CSV' }));
    expect(await screen.findByText('Export completed.')).toBeInTheDocument();
    expect(saved[0].text).toContain(`"'=HYPERLINK(""https://contoso.com"")"`);
    expect(saved[0].text.trim().split('\r\n')).toHaveLength(2);
    jest.spyOn(session.services.audit, 'exportCsv').mockResolvedValue({ data: 'x', isComplete: false, readAt: '' });
    await userEvent.click(screen.getByRole('button', { name: 'Export to CSV' }));
    expect(await screen.findByText(/contains the first [\d,]+ entries only/)).toBeInTheDocument();
  });

  it('shows a failure with a way to try again', async () => {
    const { session } = await open(<AuditScreen />, '/audit');
    await screen.findByText('sla_days');
    jest.spyOn(session.services.audit, 'query').mockRejectedValueOnce(new AppError('throttled', '', { retryAfterSeconds: 7 }));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText(/Try again in 7 seconds/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/Try again in 7 seconds/)).not.toBeInTheDocument());
  });
});

describe('large lists', () => {
  it('counts every ticket above 5,000, page by page', async () => {
    const seed = supervisorSeed();
    seed.tickets = Array.from({ length: 5200 }, (_value, index) =>
      makeTicket(index + 1, { status: index % 2 ? 'Assigned' : 'New', createdAt: '2026-12-01T09:00:00Z', dueAt: '2026-12-02T09:00:00Z' }));
    await open(<TodayScreen />, '/dashboard', { world: createWorld(seed) });
    await waitFor(() => expect(card('Open tickets')).toHaveTextContent('5,200'), { timeout: 20000 });
    expect(card('Overdue')).toHaveTextContent('5,200');
    expect(screen.queryByText(/The figures are incomplete/)).not.toBeInTheDocument();
  });

  it('warns on every screen with figures when not all tickets could be read', async () => {
    for (const [element, path] of [[<TodayScreen key="1" />, '/dashboard'], [<ReportsScreen key="2" />, '/analytics']] as const) {
      const world = createWorld(supervisorSeed());
      const { session, unmount } = await open(<div />, path, { world });
      unmount();
      const read = session.services.reports.getAgentNumbers.bind(session.services.reports);
      expect((await read({})).isComplete).toBe(true);
      const original = Object.getPrototypeOf(session.services.tickets).queryAll as (...values: unknown[]) => Promise<{ items: unknown[] }>;
      const spy = jest.spyOn(Object.getPrototypeOf(session.services.tickets), 'queryAll')
        .mockImplementation(async function (this: unknown, ...values: unknown[]) {
          return { ...(await original.apply(this, values)), isComplete: false };
        });
      const shown = await open(element, path, { world: createWorld(supervisorSeed()) });
      expect(await screen.findByText(/The figures are incomplete/)).toBeInTheDocument();
      shown.unmount();
      spy.mockRestore();
    }
  });
});

describe('routes', () => {
  it('are for supervisors only, and every screen can be loaded', async () => {
    expect(supervisorRoutes.every(route => route.roles.join() === 'supervisor' && !!route.title())).toBe(true);
    const loaded = await Promise.all(supervisorRoutes.map(route => route.load()));
    expect(loaded.every(module => typeof module.default === 'function')).toBe(true);
  });
});
