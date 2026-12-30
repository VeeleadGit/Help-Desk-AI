import { WorkingCalendar } from './calendar';
import { inDays } from './testData';
import { defaultSettings } from './settings';
import { dueAfterPause, dueDate, finishedLate, slaInfo, slaState, firstReplyMet } from './sla';
import { berlin, ticket } from './testData';

// Created Monday 10:00, due Wednesday 10:00 in Berlin: 18 working hours, 75 percent used on Tuesday at 14:30.
const base = ticket({ createdAt: '2027-01-04T09:00:00Z', dueAt: '2027-01-06T09:00:00Z', status: 'InProgress' });
const at = (iso: string): Date => new Date(iso);

describe('SLA state (SLA-11)', () => {
  it.each([
    ['2027-01-05T13:29:00Z', 'OnTrack'],
    ['2027-01-05T13:30:00Z', 'AtRisk'],
    ['2027-01-06T09:00:00Z', 'AtRisk'],
    ['2027-01-06T09:00:01Z', 'Breached']
  ])('at %s: %s', (now, expected) => {
    expect(slaState(base, berlin, at(now))).toBe(expected);
  });

  it('has no clock for finished, spam and linked tickets, and pauses in Pending', () => {
    const late = at('2027-02-01T09:00:00Z');
    (['Resolved', 'Closed', 'Merged', 'Spam'] as const).forEach(status =>
      expect(slaState({ ...base, status }, berlin, late)).toBe('None'));
    expect(slaState({ ...base, mergedIntoId: 3 }, berlin, late)).toBe('None');
    expect(slaState({ ...base, status: 'Pending' }, berlin, late)).toBe('Paused');
    expect(slaState({ ...base, dueAt: undefined }, berlin, late)).toBe('Unconfigured');
  });

  it('gives working minutes left and the used share', () => {
    expect(slaInfo(base, berlin, at('2027-01-05T09:00:00Z'))).toEqual({
      state: 'OnTrack', remainingMinutes: 540, usedPercent: 50 });
    expect(slaInfo(base, berlin, at('2027-01-06T10:00:00Z'))).toEqual({
      state: 'Breached', remainingMinutes: -60, usedPercent: 106 });
    expect(slaInfo({ ...base, status: 'Closed' }, berlin, at('2027-01-06T10:00:00Z'))).toEqual({ state: 'None' });
  });
});

describe('due date', () => {
  it('uses the working days of the priority', () => {
    const days = inDays({ Critical: 1, High: 2, Medium: 3, Low: 5 });
    expect(dueDate('2027-01-04T09:00:00Z', 'Critical', days, berlin)).toBe('2027-01-05T09:00:00.000Z');
    expect(dueDate('2027-01-04T09:00:00Z', 'Low', days, berlin)).toBe('2027-01-11T09:00:00.000Z');
    expect(dueDate('2027-01-04T09:00:00Z', 'Low', { ...days, Low: { ...days.Low, solve: { value: 0, unit: 'days' } } }, berlin)).toBeUndefined();
  });

  it('moves by the working time of a pause (SLA-12: Friday 17:00 to Monday 10:00 = 2 hours)', () => {
    const now = at('2027-01-11T09:00:00Z');
    expect(dueAfterPause('2027-01-12T09:00:00.000Z', '2027-01-08T16:00:00Z', berlin, now)).toBe('2027-01-12T11:00:00.000Z');
  });

  it('adds up two pauses and ignores a pause outside working hours', () => {
    const first = dueAfterPause('2027-01-06T09:00:00.000Z', '2027-01-04T09:00:00Z', berlin, at('2027-01-04T10:00:00Z'));
    const second = dueAfterPause(first, '2027-01-04T12:00:00Z', berlin, at('2027-01-04T14:00:00Z'));
    expect(second).toBe('2027-01-06T12:00:00.000Z');
    expect(dueAfterPause(second, '2027-01-04T19:00:00Z', berlin, at('2027-01-05T06:00:00Z'))).toBe(second);
    expect(dueAfterPause(undefined, '2027-01-04T09:00:00Z', berlin, at('2027-01-05T09:00:00Z'))).toBeUndefined();
    expect(dueAfterPause(second, undefined, berlin, at('2027-01-05T09:00:00Z'))).toBe(second);
  });

  it('recognises tickets that were finished late', () => {
    expect(finishedLate({ status: 'Resolved', dueAt: base.dueAt, resolvedAt: '2027-01-06T09:00:01Z' })).toBe(true);
    expect(finishedLate({ status: 'Resolved', dueAt: base.dueAt, resolvedAt: '2027-01-06T09:00:00Z' })).toBe(false);
    expect(finishedLate({ status: 'Resolved', resolvedAt: '2027-01-06T09:00:00Z' })).toBe(false);
  });
});

describe('response targets', () => {
  const targets = defaultSettings().sla_targets;
  const office = defaultSettings().sla_config;
  const clock = new WorkingCalendar(office, 'UTC', ['Critical']);
  // Friday, one hour before the end of work.
  const friday = '2027-01-08T17:00:00Z';

  it('counts minutes and hours of working time, and whole working days', () => {
    expect(dueDate(friday, 'High', targets, clock, 'firstReply')).toBe('2027-01-08T18:00:00.000Z');
    expect(dueDate(friday, 'High', targets, clock)).toBe('2027-01-11T16:00:00.000Z');
    expect(dueDate(friday, 'Medium', targets, clock)).toBe('2027-01-12T17:00:00.000Z');
  });

  it('runs day and night for Critical', () => {
    expect(dueDate(friday, 'Critical', targets, clock, 'firstReply')).toBe('2027-01-08T17:30:00.000Z');
    expect(dueDate(friday, 'Critical', targets, clock)).toBe('2027-01-08T21:00:00.000Z');
  });

  it('shows the clock of the first reply until somebody has answered', () => {
    const open = { status: 'Assigned' as const, priority: 'High' as const, createdAt: friday, dueAt: '2027-01-11T16:00:00.000Z', firstReplyDueAt: '2027-01-08T18:00:00.000Z' };
    expect(slaInfo(open, clock, new Date('2027-01-08T17:30:00Z')).firstReply).toEqual({ state: 'OnTrack', remainingMinutes: 30 });
    expect(slaInfo(open, clock, new Date('2027-01-08T17:50:00Z')).firstReply?.state).toBe('AtRisk');
    expect(slaInfo(open, clock, new Date('2027-01-11T10:00:00Z')).firstReply?.state).toBe('Breached');
    expect(slaInfo({ ...open, firstReplyAt: '2027-01-08T17:10:00.000Z' }, clock, new Date('2027-01-11T10:00:00Z')).firstReply).toBeUndefined();
    expect(firstReplyMet({ ...open, firstReplyAt: '2027-01-08T17:10:00.000Z' })).toBe(true);
    expect(firstReplyMet({ ...open, firstReplyAt: '2027-01-11T09:00:00.000Z' })).toBe(false);
  });
});
