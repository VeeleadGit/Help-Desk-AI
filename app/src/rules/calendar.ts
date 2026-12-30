/**
 * Working calendar: working hours, working days and holidays in the time zone of the data site.
 * All calculations use whole days of the local calendar, so daylight saving changes do not shift working hours.
 */
import type { TicketPriority } from './types';

export interface ICalendarSettings {
  /** 24-hour time, "09:00". "24:00" is allowed as an end. */
  workStart: string;
  workEnd: string;
  /** 0 = Sunday to 6 = Saturday. */
  workingDays: number[];
  /** Local dates, "2026-12-25". */
  holidays: string[];
}

interface ILocalTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

interface IWindow {
  open: number;
  close: number;
}

const MINUTE = 60000;
export const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Ten years: a limit against endless loops when a calendar has almost no working time. */
const MAX_DAYS = 3660;

const formatters: { [timeZone: string]: Intl.DateTimeFormat } = {};

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  if (!formatters[timeZone]) {
    formatters[timeZone] = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }
  return formatters[timeZone];
}

export function isKnownTimeZone(timeZone: string): boolean {
  try {
    return !!timeZone && !!formatterFor(timeZone);
  } catch {
    return false;
  }
}

function toLocal(time: number, timeZone: string): ILocalTime {
  // en-US gives "12/25/2026, 14:05:09"; some browsers write midnight as 24.
  const parts = (formatterFor(timeZone).format(new Date(time)).match(/\d+/g) || []).map(Number);
  return { month: parts[0], day: parts[1], year: parts[2], hour: parts[3] % 24, minute: parts[4], second: parts[5] };
}

function offsetAt(time: number, timeZone: string): number {
  const local = toLocal(time, timeZone);
  const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
  return asUtc - Math.floor(time / 1000) * 1000;
}

/**
 * Moment of a local wall-clock time. `localAsUtc` is that wall-clock time read as if it were UTC.
 * A time that occurs twice gives the first moment; a time skipped by daylight saving gives the moment after the gap.
 */
function fromLocal(localAsUtc: number, timeZone: string): number {
  const before = offsetAt(localAsUtc - DAY, timeZone);
  const after = offsetAt(localAsUtc + DAY, timeZone);
  const candidates = [localAsUtc - before, localAsUtc - after].sort((a, b) => a - b);
  for (const candidate of candidates) {
    if (candidate + offsetAt(candidate, timeZone) === localAsUtc) {
      return candidate;
    }
  }
  return localAsUtc - before;
}

/** Minutes after midnight, or undefined when the text is not a time from 00:00 to 24:00. */
export function parseTime(text: string): number | undefined {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text || '');
  if (!match) {
    return undefined;
  }
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return Number(match[2]) < 60 && minutes <= 24 * 60 ? minutes : undefined;
}

function two(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Accepts a Date, ISO text or nothing; NaN stands for "no usable date". */
export function timeOf(value: string | Date | undefined): number {
  return value ? new Date(value).getTime() : NaN;
}

export class WorkingCalendar {
  public readonly timeZone: string;
  /** Length of a normal working day in milliseconds; 0 when working hours or working days are missing. */
  public readonly dayLength: number;

  private readonly _start: number;
  private readonly _end: number;
  private readonly _workingDays: { [day: number]: boolean } = {};
  private readonly _holidays: { [date: string]: boolean } = {};
  private readonly _windows: { [day: number]: IWindow } = {};
  private readonly _dayStarts: { [day: number]: number } = {};
  private _roundTheClock: WorkingCalendar | undefined;

  /** An unknown time zone is replaced by UTC; the settings screen shows a warning (see settings.ts). */
  public constructor(settings: ICalendarSettings, timeZone: string, private readonly _withoutPause: readonly TicketPriority[] = []) {
    this.timeZone = isKnownTimeZone(timeZone) ? timeZone : 'UTC';
    const start = parseTime(settings.workStart);
    const end = parseTime(settings.workEnd);
    this._start = start || 0;
    this._end = start === undefined ? 0 : end || 0;
    settings.workingDays.forEach(day => { this._workingDays[day] = true; });
    settings.holidays.forEach(date => { this._holidays[date] = true; });
    const hasDays = settings.workingDays.some(day => day >= 0 && day <= 6);
    this.dayLength = hasDays ? Math.max(0, this._end - this._start) * MINUTE : 0;
  }

  /** The clock for tickets of this priority: working time, or day and night. */
  public forPriority(priority: TicketPriority): WorkingCalendar {
    if (this._withoutPause.indexOf(priority) < 0) {
      return this;
    }
    this._roundTheClock = this._roundTheClock ?? new WorkingCalendar({ workStart: '00:00', workEnd: '24:00', workingDays: [0, 1, 2, 3, 4, 5, 6], holidays: [] }, this.timeZone);
    return this._roundTheClock;
  }

  /** Number of the local calendar day (days since 1 January 1970). */
  public dayNumber(time: number): number {
    const local = toLocal(time, this.timeZone);
    return Date.UTC(local.year, local.month - 1, local.day) / DAY;
  }

  public startOfDay(dayNumber: number): number {
    if (this._dayStarts[dayNumber] === undefined) {
      this._dayStarts[dayNumber] = fromLocal(dayNumber * DAY, this.timeZone);
    }
    return this._dayStarts[dayNumber];
  }

  public weekday(dayNumber: number): number {
    return (((dayNumber + 4) % 7) + 7) % 7;
  }

  public localDate(dayNumber: number): string {
    const date = new Date(dayNumber * DAY);
    return `${date.getUTCFullYear()}-${two(date.getUTCMonth() + 1)}-${two(date.getUTCDate())}`;
  }

  public isWorkingDay(dayNumber: number): boolean {
    return !!this._workingDays[this.weekday(dayNumber)] && !this._holidays[this.localDate(dayNumber)];
  }

  /** The moment when `milliseconds` of working time have passed since `from`; undefined without working time. */
  public addWorkingTime(from: number, milliseconds: number): number | undefined {
    if (isNaN(from) || this.dayLength <= 0) {
      return undefined;
    }
    let left = Math.max(0, milliseconds);
    const first = this.dayNumber(from);
    for (let day = first; day < first + MAX_DAYS; day++) {
      const window = this._window(day);
      if (window) {
        const start = Math.max(from, window.open);
        if (start < window.close) {
          if (left <= window.close - start) {
            return start + left;
          }
          left -= window.close - start;
        }
      }
    }
    return undefined;
  }

  public addWorkingDays(from: number, days: number): number | undefined {
    return this.addWorkingTime(from, days * this.dayLength);
  }

  /** Working time between two moments; negative when `to` is earlier than `from`. */
  public workingTimeBetween(from: number, to: number): number {
    if (isNaN(from) || isNaN(to) || this.dayLength <= 0) {
      return 0;
    }
    if (to < from) {
      return -this.workingTimeBetween(to, from);
    }
    let total = 0;
    const first = this.dayNumber(from);
    const last = Math.min(this.dayNumber(to), first + MAX_DAYS);
    for (let day = first; day <= last; day++) {
      const window = this._window(day);
      if (window) {
        total += Math.max(0, Math.min(window.close, to) - Math.max(window.open, from));
      }
    }
    return total;
  }

  /** Start of the local day, `offset` days away from the day of `time`. */
  public dayStart(time: number, offset: number = 0): number {
    return this.startOfDay(this.dayNumber(time) + offset);
  }

  /** Start of the week (Monday), `offset` weeks away. */
  public weekStart(time: number, offset: number = 0): number {
    const day = this.dayNumber(time);
    return this.startOfDay(day - ((this.weekday(day) + 6) % 7) + offset * 7);
  }

  /** Start of the local month, `offset` months away. */
  public monthStart(time: number, offset: number = 0): number {
    const local = toLocal(time, this.timeZone);
    return this.startOfDay(Date.UTC(local.year, local.month - 1 + offset, 1) / DAY);
  }

  private _window(day: number): IWindow | undefined {
    if (!this.isWorkingDay(day)) {
      return undefined;
    }
    if (!this._windows[day]) {
      this._windows[day] = {
        open: fromLocal(day * DAY + this._start * MINUTE, this.timeZone),
        close: fromLocal(day * DAY + this._end * MINUTE, this.timeZone)
      };
    }
    return this._windows[day];
  }
}

/** "Dec 30, 2026, 2:17 AM" in the given time zone, for texts that are saved (the app is in English). */
export function writtenTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })
    .format(new Date(iso)).replace(/\u202f/g, ' ');
}
