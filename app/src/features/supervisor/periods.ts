import type { IDateRange } from '../../domain';
import { isUsableTimeZone } from '../../rules';
import type { IReportService } from '../../services/contracts';

export type PeriodKey =
  | 'today' | 'last7Days' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'last30Days' | 'last12Months' | 'all' | 'custom';

/** Periods for figures, in the order of the list. "all" is left out: it would read every ticket. */
export const REPORT_PERIODS: readonly PeriodKey[] = [
  'today', 'last7Days', 'thisWeek', 'thisMonth', 'lastMonth', 'last30Days', 'last12Months', 'custom'
];

/** A chosen period. Dates belong to `custom` only and are calendar dates of the site, "2026-12-25". */
export interface IPeriodChoice {
  key: PeriodKey;
  from?: string;
  to?: string;
}

const DAY = 86400000;

/** A real calendar date: "2026-02-30" is refused. */
export function isDate(text: string | undefined): text is string {
  return !!text && /^\d{4}-\d{2}-\d{2}$/.test(text) && !isNaN(Date.parse(text)) && new Date(text).toISOString().slice(0, 10) === text;
}

export function isValidChoice(choice: IPeriodChoice): boolean {
  return choice.key !== 'custom' || (isDate(choice.from) && isDate(choice.to) && choice.from <= choice.to);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

/** First and last day of a month: 0 = the month of `date`, -1 = the month before. */
export function monthOf(date: string, offset: number): { from: string; to: string } {
  const [year, month] = date.split('-').map(Number);
  const day = (value: number): string => new Date(value).toISOString().slice(0, 10);
  return { from: day(Date.UTC(year, month - 1 + offset, 1)), to: day(Date.UTC(year, month + offset, 0)) };
}

/** Calendar date of a moment on the site. */
export function siteDate(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: isUsableTimeZone(timeZone) ? timeZone : 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(iso));
  const part = (type: string): string => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Turns the choice into moments. The clock and the calendar of the service decide what "today" is. */
export async function resolvePeriod(
  choice: IPeriodChoice, reports: Pick<IReportService, 'getPeriod' | 'getRange' | 'getLastSevenDays'>, timeZone: string
): Promise<IDateRange> {
  switch (choice.key) {
    case 'today':
    case 'thisWeek':
    case 'thisMonth':
      return reports.getPeriod(choice.key);
    case 'last7Days':
      return reports.getLastSevenDays();
    case 'all':
      return {};
    case 'custom':
      return reports.getRange(choice.from as string, choice.to as string);
    default: {
      const { to } = await reports.getPeriod('today');
      const today = siteDate(to as string, timeZone);
      if (choice.key === 'last30Days') {
        return reports.getRange(addDays(today, -29), today);
      }
      const month = monthOf(today, choice.key === 'lastMonth' ? -1 : -11);
      return reports.getRange(month.from, choice.key === 'lastMonth' ? month.to : today);
    }
  }
}
