/**
 * Moves the sample to the present, so that a demo does not look old. Pure function, usable in the browser.
 * The shift is a whole number of weeks: weekdays, working hours, holidays and every due-date state stay correct.
 * Dates written in words inside a ticket or article ("starts on 1 December") are not changed.
 */
const WEEK = 7 * 24 * 60 * 60 * 1000;
const MOMENT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?Z/g;
const QUOTED_DAY = /(?<=")\d{4}-\d{2}-\d{2}(?=\\?")/g;

/** Weeks between the reference moment of the sample and `now`, rounded down, so nothing lies in the future. */
export const weeksUntil = (referenceNow, now) => Math.floor((now - Date.parse(referenceNow)) / WEEK);

export function shiftDates(value, weeks) {
  if (Array.isArray(value)) return value.map((item) => shiftDates(item, weeks));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shiftDates(item, weeks)]));
  if (typeof value !== 'string') return value;
  const move = (text) => new Date(Date.parse(text) + weeks * WEEK).toISOString();
  return value
    .replace(MOMENT, (text) => (text.length === 24 ? move(text) : `${move(text).slice(0, text.length - 1)}Z`))
    .replace(QUOTED_DAY, (text) => move(`${text}T00:00:00Z`).slice(0, 10));
}
