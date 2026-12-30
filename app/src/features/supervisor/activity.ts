import type { IDayActivity } from '../../rules';
import { addDays } from './periods';

export type ActivityStep = 'day' | 'week' | 'month';

export interface IActivityRow extends Omit<IDayActivity, 'date'> {
  /** First day of the row; a week starts on Monday. A month is "2026-12". */
  start: string;
}

/** Up to 31 rows stay readable: longer periods are shown by week, then by month. */
export function activityStep(days: number): ActivityStep {
  return days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
}

export function groupActivity(days: readonly IDayActivity[], step: ActivityStep = activityStep(days.length)): IActivityRow[] {
  const rows: IActivityRow[] = [];
  days.forEach(({ date, created, resolved, replies }) => {
    const start = step === 'day' ? date : step === 'month' ? date.slice(0, 7) : addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
    const last = rows[rows.length - 1];
    if (last?.start === start) {
      last.created += created;
      last.resolved += resolved;
      last.replies += replies;
    } else {
      rows.push({ start, created, resolved, replies });
    }
  });
  return rows;
}
