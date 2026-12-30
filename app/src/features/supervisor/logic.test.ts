import { AUDIT_ACTIONS } from '../../domain';
import { createWorld } from '../../testing/harness';
import type { IAgentNumbers } from '../../rules';
import { groupActivity } from './activity';
import { agentsToCsv, sortAgents } from './agentColumns';
import { changeText, parseTicketNumber } from './AuditScreen';
import { addDays, type IPeriodChoice, isDate, isValidChoice, monthOf, resolvePeriod, siteDate } from './periods';
import { auditActionsOf, auditActionText, outcomeText, periodText, withShare } from './texts';

describe('periods', () => {
  it('knows real calendar dates only', () => {
    expect(['2026-12-25', '2028-02-29'].every(isDate)).toBe(true);
    expect(['2026-02-30', '2026-13-01', '25.12.2026', '', undefined].some(isDate)).toBe(false);
    expect(isValidChoice({ key: 'custom', from: '2026-12-02', to: '2026-12-01' })).toBe(false);
    expect(isValidChoice({ key: 'custom', from: '2026-12-01', to: '2026-12-01' })).toBe(true);
    expect(isValidChoice({ key: 'today' })).toBe(true);
  });

  it('crosses months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthOf('2027-01-15', -1)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthOf('2028-02-10', 0).to).toBe('2028-02-29');
    expect(monthOf('2026-12-14', -11).from).toBe('2026-01-01');
  });

  it('uses the calendar date of the site, not of the computer', () => {
    expect(siteDate('2026-12-31T23:30:00Z', 'Europe/London')).toBe('2026-12-31');
    expect(siteDate('2026-12-31T23:30:00Z', 'Asia/Tokyo')).toBe('2027-01-01');
    expect(siteDate('2026-12-31T23:30:00Z', 'Not/AZone')).toBe('2026-12-31');
  });

  it('turns every choice into complete days of the site', async () => {
    const { reports } = createWorld().as('sue').services;
    const range = (choice: IPeriodChoice): ReturnType<typeof resolvePeriod> => resolvePeriod(choice, reports, 'Europe/London');
    const now = '2026-12-14T10:00:00.000Z';
    expect(await range({ key: 'today' })).toEqual({ from: '2026-12-14T00:00:00.000Z', to: now });
    expect(await range({ key: 'thisMonth' })).toEqual({ from: '2026-12-01T00:00:00.000Z', to: now });
    expect(await range({ key: 'last7Days' })).toEqual({ from: '2026-12-08T00:00:00.000Z', to: now });
    expect(await range({ key: 'lastMonth' })).toEqual({ from: '2026-11-01T00:00:00.000Z', to: '2026-11-30T23:59:59.999Z' });
    expect(await range({ key: 'last30Days' })).toEqual({ from: '2026-11-15T00:00:00.000Z', to: '2026-12-14T23:59:59.999Z' });
    expect((await range({ key: 'last12Months' })).from).toBe('2026-01-01T00:00:00.000Z');
    // Summer time: the day starts at 23:00 UTC.
    expect((await range({ key: 'custom', from: '2026-07-01', to: '2026-07-01' })))
      .toEqual({ from: '2026-06-30T23:00:00.000Z', to: '2026-07-01T22:59:59.999Z' });
    expect(await range({ key: 'all' })).toEqual({});
  });
});

describe('activity', () => {
  const day = (date: string): { date: string; created: number; resolved: number; replies: number } => ({ date, created: 1, resolved: 2, replies: 3 });

  it('adds days to weeks from Monday and to months, and loses nothing', () => {
    // Sunday 13, Monday 14, Tuesday 15 December.
    const days = [day('2026-12-13'), day('2026-12-14'), day('2026-12-15'), day('2027-01-01')];
    expect(groupActivity(days, 'week').map(row => [row.start, row.created])).toEqual([['2026-12-07', 1], ['2026-12-14', 2], ['2026-12-28', 1]]);
    expect(groupActivity(days, 'month')).toEqual([
      { start: '2026-12', created: 3, resolved: 6, replies: 9 }, { start: '2027-01', created: 1, resolved: 2, replies: 3 }
    ]);
  });

  it('keeps the chart readable for long periods', () => {
    const days = Array.from({ length: 365 }, (_value, index) => day(addDays('2026-01-01', index)));
    expect(groupActivity(days.slice(0, 31))).toHaveLength(31);
    expect(groupActivity(days.slice(0, 90)).length).toBeLessThan(15);
    const months = groupActivity(days);
    expect(months).toHaveLength(12);
    expect(months.reduce((sum, row) => sum + row.created, 0)).toBe(365);
  });
});

describe('agents', () => {
  const row = (name: string, open: number, slaMetPercent?: number): IAgentNumbers => ({
    agent: { person: { id: 1, name, email: `${name}@contoso.com` }, availability: 'Available', isActive: true, maxOpenTickets: 10 }, open, waiting: 0, inProgress: 0,
    pending: 0, escalated: 0, breached: 0, maxOpen: 10, loadPercent: open * 10, workload: 'available', assignedInRange: 0, resolvedInRange: 0, withinTat: 0, outOfTat: 0, slaMetPercent,
    averageResolutionMinutes: slaMetPercent === undefined ? undefined : 90, reopened: 0
  });

  it('sorts, and keeps missing values at the end in both directions', () => {
    const rows = [row('Cy', 1), row('Al', 3, 50), row('Bo', 2, 100)];
    const names = (key: string, descending: boolean): string[] => sortAgents(rows, key, descending).map(item => item.agent.person.name);
    expect(names('name', false)).toEqual(['Al', 'Bo', 'Cy']);
    expect(names('open', true)).toEqual(['Al', 'Bo', 'Cy']);
    expect(names('slaMetPercent', false)).toEqual(['Al', 'Bo', 'Cy']);
    expect(names('slaMetPercent', true)).toEqual(['Bo', 'Al', 'Cy']);
  });

  it('exports hours, leaves missing values empty, and never exports a formula', () => {
    const lines = agentsToCsv([row('=cmd()', 1, 100), row('Bo', 0)]).split('\r\n');
    expect(lines[1]).toContain(`'=cmd(),Available,Available,1,10,10,`);
    expect(lines[1]).toContain(',100,1.5,');
    expect(lines[2]).toMatch(/,0,0,,,,,0$/);
  });
});

describe('audit log and texts', () => {
  it('reads ticket numbers as people write them', () => {
    expect(['HD-12', 'hd12', '#12', ' 12 '].map(parseTicketNumber)).toEqual([12, 12, 12, 12]);
    expect(parseTicketNumber('')).toBeUndefined();
    expect(['printer', 'HD-', '1 or 1'].map(parseTicketNumber)).toEqual([null, null, null]);
  });

  it('puts every action into exactly one area and has a text for it', () => {
    const configuration = createWorld().as('sue').services.audit.configActions;
    const parts = (['tickets', 'knowledge', 'configuration'] as const).map(source => auditActionsOf(source, configuration));
    expect(parts.reduce((sum, part) => sum + part.length, 0)).toBe(AUDIT_ACTIONS.length);
    expect(auditActionsOf(undefined, configuration)).toEqual(AUDIT_ACTIONS);
    AUDIT_ACTIONS.forEach(action => expect(auditActionText(action)).toMatch(/^[A-Z][A-Za-z ]+$/));
    expect(auditActionText('Approved / Published')).toBe('Approved and published');
    expect(auditActionText('Something new' as never)).toBe('Something new');
  });

  it('describes a change in words', () => {
    expect(changeText({ oldValue: 'New', newValue: 'Assigned' })).toBe('New to Assigned');
    expect(changeText({ oldValue: 'Assigned', newValue: 'InProgress' })).toBe('Assigned to In progress');
    expect(changeText({ newValue: 'New' })).toBe('Set to New');
    expect(changeText({ oldValue: 'Low' })).toBe('Low removed');
    expect(changeText({})).toBe('-');
    // A stored setting is shown in words, and only what is different.
    expect(changeText({ oldValue: '{"workingDays":[1,2],"holidays":[]}', newValue: '{"workingDays":[1,3],"holidays":[]}' }))
      .toBe('Working days: Mon, Tue to Working days: Mon, Wed');
  });

  it('has a text for every period and outcome, and no share of nothing', () => {
    expect((['today', 'last7Days', 'thisWeek', 'thisMonth', 'lastMonth', 'last30Days', 'last12Months', 'all', 'custom'] as const).every(key => !!periodText(key))).toBe(true);
    expect(outcomeText('abandoned')).toBe('No response for more than 24 hours');
    expect([withShare(1, 3), withShare(0, 0)]).toEqual(['1 (33%)', '0']);
  });
});
