import {
  activityPerDay, agentDashboard, agentNumbers, agentReport, analyticsNumbers, assistantQuality, breachRows,
  dashboardNumbers, knowledgeSummary, lastSevenDays, monthlyVolume, monthTrends, periodOf, requesterSummary, workload
} from './measures';
import type { IMeasuredSession, IMeasuredTicket } from './measures';
import { ann, ben, berlin, ticket } from './testData';
import type { IRuleTicket } from './types';

// Thursday, 14 January 2027, 13:00 in Berlin.
const now = new Date('2027-01-14T12:00:00Z');
const month = periodOf('thisMonth', berlin, now);

const done = ticket({
  id: 1, status: 'Closed', assignedAgent: ann, createdAt: '2027-01-11T09:00:00Z', assignedAt: '2027-01-11T10:00:00Z',
  resolvedAt: '2027-01-12T09:00:00Z', closedAt: '2027-01-13T09:00:00Z', dueAt: '2027-01-13T09:00:00Z', satisfactionScore: 5
});
const doneLate = ticket({
  id: 2, status: 'Resolved', assignedAgent: ann, createdAt: '2027-01-04T09:00:00Z', assignedAt: '2027-01-04T09:00:00Z',
  resolvedAt: '2027-01-08T09:00:00Z', dueAt: '2027-01-06T09:00:00Z', reopenCount: 1
});
const overdue = ticket({ id: 3, status: 'InProgress', assignedAgent: ann, createdAt: '2027-01-11T09:00:00Z', dueAt: '2027-01-13T09:00:00Z' });
const free = ticket({ id: 4, createdAt: '2027-01-13T09:00:00Z', dueAt: '2027-01-15T09:00:00Z', priority: 'Low' });
const old = ticket({ id: 5, status: 'Closed', assignedAgent: ben, createdAt: '2026-12-07T09:00:00Z', resolvedAt: '2026-12-08T09:00:00Z', closedAt: '2026-12-08T10:00:00Z', dueAt: undefined });
const linked = ticket({ id: 6, status: 'Merged', assignedAgent: ann, mergedIntoId: 1, createdAt: '2027-01-11T09:00:00Z', resolvedAt: '2027-01-12T09:00:00Z', closedAt: '2027-01-13T09:00:00Z', satisfactionScore: 2 });
const spam = ticket({ id: 7, status: 'Spam', createdAt: '2027-01-12T09:00:00Z' });
const all: IRuleTicket[] = [done, doneLate, overdue, free, old, linked, spam];

describe('supervisor numbers', () => {
  it('counts each ticket once; linked tickets and spam are left out', () => {
    const numbers = dashboardNumbers(all, month, berlin, now);
    expect(numbers).toMatchObject({ total: 4, open: 2, unassigned: 1, createdInRange: 4, resolvedInRange: 2, reopenedInRange: 1 });
    expect(numbers.byStatus).toMatchObject({ New: 1, InProgress: 1, Resolved: 1, Closed: 1, Merged: 0, Spam: 1 });
    expect(numbers.bySla).toMatchObject({ Breached: 1, OnTrack: 1, None: 2 });
    expect(numbers.byPriority).toEqual({ Critical: 0, High: 3, Medium: 0, Low: 1 });
  });

  it('SLA-15: queue, dashboard, agent table and monthly chart show the same number of overdue tickets', () => {
    const rows = breachRows(all, berlin, now);
    const agents = agentNumbers(all, [{ person: ann, availability: 'Available', isActive: true, maxOpenTickets: 0 }], month, 15, berlin, now);
    const chart = monthlyVolume(all, berlin, now).reduce((sum, item) => sum + item.breached, 0);
    expect([rows.length, dashboardNumbers(all, month, berlin, now).bySla.Breached, agents[0].breached, chart]).toEqual([1, 1, 1, 1]);
    expect(rows[0].ticket.id).toBe(3);
  });

  it('measures agents in working minutes', () => {
    const [row] = agentNumbers(all, [{ person: ann, availability: 'Available', isActive: true, maxOpenTickets: 2 }], month, 15, berlin, now);
    expect(row).toMatchObject({
      open: 1, inProgress: 1, waiting: 0, maxOpen: 2, loadPercent: 50, workload: 'available',
      assignedInRange: 3, resolvedInRange: 2, slaMetPercent: 50, reopened: 1,
      averageResolutionMinutes: (540 + 4 * 540) / 2,
      averageScore: 3.5 // the score of the linked ticket counts
    });
  });

  it('QA-9: shows a load above the maximum as it is', () => {
    const many = Array.from({ length: 34 }, (_item, index) => ticket({ id: index + 20, status: 'Assigned', assignedAgent: ann }));
    const [row] = agentNumbers(many, [{ person: ann, availability: 'Available', isActive: true, maxOpenTickets: 0 }], month, 15, berlin, now);
    expect(row).toMatchObject({ open: 34, maxOpen: 15, loadPercent: 227, workload: 'overloaded' });
  });

  it('names the workload', () => {
    const agent = { availability: 'Available', isActive: true };
    expect([59, 60, 89, 90].map(load => workload(agent, load))).toEqual(['available', 'busy', 'busy', 'overloaded']);
    expect(workload({ ...agent, isActive: false }, 0)).toBe('inactive');
    expect(workload({ ...agent, availability: 'Unavailable' }, 0)).toBe('unavailable');
  });
});

describe('agent and requester numbers', () => {
  it('compares this week with last week', () => {
    expect(agentDashboard(all, ann, ['hardware'], berlin, now)).toEqual({
      open: 1, createdYesterday: 0, finishedThisWeek: 1, finishedLastWeek: 1, breached: 1, unassignedInMyCategories: 1
    });
  });

  it('leaves escalated tickets with a new due date out of the breaches', () => {
    expect(agentReport(all, ann, berlin, now)).toMatchObject({ finishedThisMonth: 2, breached: 1, notOverduePercent: 67 });
    const rescheduled = { ...overdue, isEscalated: true, dueAt: '2027-01-15T09:00:00Z' };
    expect(agentReport([rescheduled], ann, berlin, now)).toMatchObject({ breached: 0, notOverduePercent: 100 });
    expect(agentReport([], ann, berlin, now)).toMatchObject({ notOverduePercent: 100, averageHandlingMinutes: undefined });
  });

  it('gives a requester 0, 1 and many without errors (REQ-1)', () => {
    expect(requesterSummary([], berlin, now)).toEqual({ open: 0, resolvedThisMonth: 0, latestOpenId: undefined });
    expect(requesterSummary([done, linked, free, { ...overdue, modifiedAt: '2027-01-14T09:00:00Z' }], berlin, now))
      .toEqual({ open: 2, resolvedThisMonth: 2, latestOpenId: 3 });
  });
});

describe('time series', () => {
  it('fills days without tickets and uses the local day of the site', () => {
    const lateEvening = ticket({ id: 9, createdAt: '2027-01-12T23:30:00Z' }); // 13 January, 00:30 in Berlin
    const days = activityPerDay([done, lateEvening], lastSevenDays(berlin, now), berlin, ['2027-01-14T08:00:00Z', '2026-01-01T08:00:00Z']);
    expect(days).toHaveLength(7);
    expect(days[0].date).toBe('2027-01-08');
    expect(days.filter(day => day.created + day.resolved + day.replies > 0)).toEqual([
      { date: '2027-01-11', created: 1, resolved: 0, replies: 0 },
      { date: '2027-01-13', created: 1, resolved: 1, replies: 0 },
      { date: '2027-01-14', created: 0, resolved: 0, replies: 1 }
    ]);
  });

  it('groups by month and compares with the last one', () => {
    const months = monthlyVolume(all, berlin, now, 3);
    expect(months.map(item => [item.month, item.total])).toEqual([['2026-11', 0], ['2026-12', 1], ['2027-01', 4]]);
    months.forEach(item => expect(item.open + item.finished + item.breached).toBe(item.total));
    const trends = monthTrends(all, berlin, now);
    expect(trends.created).toEqual({ current: 4, previous: 1 });
    expect(trends.averageResolutionMinutes).toEqual({ current: 1350, previous: 540 });
    expect(monthTrends([done], berlin, now).created.previous).toBeUndefined();
  });

  it('gives distributions and quality for a range', () => {
    const measured = all.map((item): IMeasuredTicket => ({ ...item, type: item.id === 4 ? 'Request' : 'Incident', channel: 'Portal' }));
    expect(analyticsNumbers(measured, month, berlin)).toMatchObject({
      byType: [{ key: 'Incident', count: 3 }, { key: 'Request', count: 1 }], byChannel: [{ key: 'Portal', count: 4 }],
      slaMetPercent: 50, satisfaction: { answers: 2, average: 3.5 }
    });
    expect(analyticsNumbers([], month, berlin)).toMatchObject({ byCategory: [], slaMetPercent: undefined });
  });
});

describe('assistant and knowledge', () => {
  const session = (outcome: IMeasuredSession['outcome'], startedAt: string = '2027-01-12T09:00:00Z'): IMeasuredSession =>
    ({ outcome, startedAt });

  it('divides solved sessions by all sessions', () => {
    const quality = assistantQuality([
      session('solved'), session('ticket_created'), session('error'), session('open'), session('open', '2027-01-14T11:00:00Z'),
      session('solved', '2026-12-01T09:00:00Z')
    ], month, now);
    expect(quality).toMatchObject({ sessions: 5, deflectionPercent: 20 });
    expect(quality.byOutcome).toMatchObject({ solved: 1, abandoned: 1, open: 1, error: 1, ticket_created: 1 });
    expect(assistantQuality([], month, now).deflectionPercent).toBeUndefined();
  });

  it('counts articles', () => {
    const author = ann;
    expect(knowledgeSummary([
      { status: 'Published', author, publishedAt: '2026-01-01T09:00:00Z' }, { status: 'Published', author, publishedAt: '2027-01-01T09:00:00Z' },
      { status: 'In Review', author }, { status: 'Draft', author }
    ], berlin, now)).toEqual({ total: 4, published: 2, waitingForApproval: 1, outdated: 1 });
  });
});
