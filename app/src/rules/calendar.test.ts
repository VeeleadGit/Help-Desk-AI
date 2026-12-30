import { inDays } from './testData';
import { WorkingCalendar, isKnownTimeZone, parseTime, writtenTime } from './calendar';
import { defaultSettings } from './settings';
import { dueDate } from './sla';
import { ianaTimeZone } from './timeZones';

const hours = defaultSettings().sla_config;

function calendar(timeZone: string, holidays: string[] = []): WorkingCalendar {
  return new WorkingCalendar({ ...hours, holidays }, timeZone);
}

function due(timeZone: string, createdAt: string, days: number, holidays: string[] = []): string | undefined {
  return dueDate(createdAt, 'High', inDays({ Critical: 1, High: days, Medium: 3, Low: 5 }), calendar(timeZone, holidays));
}

describe('due dates (test strategy SLA-1 to SLA-9)', () => {
  it.each([
    ['SLA-1 normal day', 'Europe/Berlin', '2027-01-04T09:00Z', 1, [], '2027-01-05T09:00'],
    ['SLA-2 over a weekend', 'Europe/Berlin', '2027-01-08T15:00Z', 1, [], '2027-01-11T15:00'],
    ['SLA-3 created on Saturday', 'Europe/Berlin', '2027-01-09T11:00Z', 1, [], '2027-01-11T17:00'],
    ['SLA-4 created at closing time', 'Europe/Berlin', '2027-01-08T17:00Z', 2, [], '2027-01-12T17:00'],
    ['SLA-5 holiday on Monday', 'Europe/Berlin', '2027-01-08T15:00Z', 1, ['2027-01-11'], '2027-01-12T15:00'],
    ['SLA-6 created before opening', 'Europe/Berlin', '2027-01-04T06:00Z', 3, [], '2027-01-06T17:00'],
    ['SLA-7 clock goes forward', 'Europe/Berlin', '2027-03-26T15:00Z', 1, [], '2027-03-29T14:00'],
    ['SLA-8 half-hour zone', 'Asia/Kolkata', '2027-01-08T10:30Z', 2, [], '2027-01-12T10:30'],
    ['SLA-9 clock goes forward in New York', 'America/New_York', '2027-03-12T21:00Z', 1, [], '2027-03-15T20:00'],
    ['clock goes back', 'Europe/Berlin', '2026-10-23T14:00Z', 1, [], '2026-10-26T15:00'],
    ['part of a day', 'Europe/Berlin', '2027-01-04T09:00Z', 0.5, [], '2027-01-04T13:30']
  ] as [string, string, string, number, string[], string][])('%s', (_, zone, created, days, holidays, expected) => {
    expect(due(zone, created, days, holidays)).toBe(`${expected}:00.000Z`);
  });
});

describe('WorkingCalendar', () => {
  it('measures the time that it adds, also over a clock change', () => {
    const berlin = calendar('Europe/Berlin');
    const start = Date.parse('2027-03-25T08:12:00Z');
    const amount = 23.5 * 3600000;
    const end = berlin.addWorkingTime(start, amount);
    expect(berlin.workingTimeBetween(start, end || 0)).toBe(amount);
    expect(berlin.workingTimeBetween(end || 0, start)).toBe(-amount);
  });

  it('gives no result and never loops for ever without working time', () => {
    const start = Date.parse('2027-01-04T09:00:00Z');
    expect(new WorkingCalendar({ ...hours, workingDays: [] }, 'UTC').addWorkingDays(start, 1)).toBeUndefined();
    expect(new WorkingCalendar({ ...hours, workEnd: '08:00' }, 'UTC').addWorkingDays(start, 1)).toBeUndefined();
    expect(new WorkingCalendar({ ...hours, workStart: 'nine' }, 'UTC').dayLength).toBe(0);
    expect(calendar('UTC').addWorkingDays(NaN, 1)).toBeUndefined();
  });

  it('supports a working day until midnight', () => {
    const all = new WorkingCalendar({ workStart: '00:00', workEnd: '24:00', workingDays: [0, 1, 2, 3, 4, 5, 6], holidays: [] }, 'UTC');
    const start = Date.parse('2027-01-04T22:00:00Z');
    expect(all.addWorkingDays(start, 1)).toBe(start + 24 * 3600000);
  });

  it('finds the start of day, week and month in the time zone of the site', () => {
    const auckland = calendar('Pacific/Auckland');
    const time = Date.parse('2027-01-31T12:00:00Z'); // Monday 1 February, 01:00 in Auckland
    const iso = (value: number): string => new Date(value).toISOString();
    expect(iso(auckland.dayStart(time))).toBe('2027-01-31T11:00:00.000Z');
    expect(iso(auckland.weekStart(time))).toBe('2027-01-31T11:00:00.000Z');
    expect(iso(auckland.monthStart(time))).toBe('2027-01-31T11:00:00.000Z');
    expect(iso(auckland.monthStart(time, -1))).toBe('2026-12-31T11:00:00.000Z');
  });

  it('uses UTC for an unknown time zone', () => {
    expect(isKnownTimeZone('Mars/Base')).toBe(false);
    expect(new WorkingCalendar(hours, 'Mars/Base').timeZone).toBe('UTC');
  });
});

describe('helpers', () => {
  it('reads times of day', () => {
    expect([parseTime('09:30'), parseTime('24:00'), parseTime('0:05')]).toEqual([570, 1440, 5]);
    expect([parseTime('24:01'), parseTime('9:60'), parseTime('9'), parseTime('')]).toEqual([
      undefined, undefined, undefined, undefined]);
  });

  it('maps every published SharePoint time zone to a zone the browser knows', () => {
    for (let id = 2; id <= 84; id++) {
      if (id !== 52) { // not in the published list
        expect([id, isKnownTimeZone(ianaTimeZone(id) || '')]).toEqual([id, true]);
      }
    }
    expect(ianaTimeZone(23)).toBe('Asia/Kolkata');
    expect(ianaTimeZone(999)).toBeUndefined();
  });
});

describe('writtenTime', () => {
  it('writes the time of the site, not UTC', () => {
    expect(writtenTime('2026-12-29T20:47:12Z', 'Asia/Kolkata')).toBe('Dec 30, 2026, 2:17 AM');
  });
});
