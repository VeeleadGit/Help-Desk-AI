/**
 * Working-day calendar for the sample data (rules: design/05-data-model.md, section 6).
 * The sample site runs on UTC, so no daylight-saving rule is needed here. The product's own
 * calendar lives in app/src/domain and must handle every time zone.
 */
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const minutesOf = (clock) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * 60 + minutes;
};

const dayStart = (ms) => Math.floor(ms / DAY) * DAY;

/** Opening and closing time of the UTC day that contains `ms`, or null on a day off. */
function workingWindow(ms, config) {
  const start = dayStart(ms);
  const date = new Date(start);
  const isWorkingDay = config.workingDays.includes(date.getUTCDay());
  if (!isWorkingDay || config.holidays.includes(date.toISOString().slice(0, 10))) return null;
  return {
    open: start + minutesOf(config.workStart) * MINUTE,
    close: start + minutesOf(config.workEnd) * MINUTE,
  };
}

/** Length of one working day in milliseconds. */
export const workingDayLength = (config) => (minutesOf(config.workEnd) - minutesOf(config.workStart)) * MINUTE;

/** Moves `from` forward by an amount of working time. */
export function addWorkingTime(from, amount, config) {
  let cursor = from;
  let left = amount;
  for (let guard = 0; guard < 3660; guard += 1) {
    const window = workingWindow(cursor, config);
    if (window) {
      const begin = Math.max(cursor, window.open);
      if (begin < window.close) {
        if (left <= window.close - begin) return begin + left;
        left -= window.close - begin;
      }
    }
    cursor = dayStart(cursor) + DAY;
  }
  throw new Error('No working time found within ten years. Check the calendar settings.');
}

/** Working time between two moments; zero if `to` is not after `from`. */
export function workingTimeBetween(from, to, config) {
  let total = 0;
  for (let day = dayStart(from); day < to; day += DAY) {
    const window = workingWindow(day, config);
    if (window) total += Math.max(0, Math.min(to, window.close) - Math.max(from, window.open));
  }
  return total;
}

export const addWorkingDays = (from, days, config) => addWorkingTime(from, days * workingDayLength(config), config);

const FINISHED = ['Resolved', 'Closed', 'Merged', 'Spam'];

/** SLA state of a ticket item at the moment `now` (both the item's dates are ISO strings). */
export function slaState(ticket, now, config) {
  if (FINISHED.includes(ticket.Status)) return 'None';
  if (!ticket.SLADueDate) return 'Unconfigured';
  if (ticket.Status === 'Pending') return 'Paused';
  const due = Date.parse(ticket.SLADueDate);
  if (now > due) return 'Breached';
  const created = Date.parse(ticket.CreatedDate);
  const total = workingTimeBetween(created, due, config);
  return total > 0 && workingTimeBetween(created, now, config) / total >= 0.75 ? 'AtRisk' : 'OnTrack';
}
