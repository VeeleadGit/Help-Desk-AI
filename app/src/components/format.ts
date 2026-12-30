import type {
  AgentAvailability, AppError, ArticleStatus, IsoDate, Role, SlaState, SourceChannel, TicketPriority, TicketStatus, TicketType
} from '../domain';
import { format, sharedStrings } from '../loc';

let cultureName = 'en-us';
let timeZone: string | undefined;

/** Called once by the shell. Dates are shown in the time zone of the data site, like the due dates. */
export function setFormatOptions(options: { cultureName?: string; timeZone?: string }): void {
  cultureName = options.cultureName || cultureName;
  timeZone = options.timeZone || undefined;
}

function toText(iso: IsoDate | undefined, options: Intl.DateTimeFormatOptions): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (isNaN(date.getTime())) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(cultureName, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }
}

export function formatDate(iso: IsoDate | undefined): string {
  return toText(iso, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: IsoDate | undefined): string {
  return toText(iso, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    // "AM" never stands alone on the next line of a narrow column.
    .replace(/\s([AP]M)$/, '\u00a0$1');
}

/** "01:20 PM", where the day is known from the place. */
export function formatTime(iso: IsoDate | undefined): string {
  return toText(iso, { hour: '2-digit', minute: '2-digit' });
}

/** "2026-12" as "Dec", for the axis of a chart. */
export function formatMonthShort(month: string): string {
  return new Intl.DateTimeFormat(cultureName, { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
}

/** How long ago, in words: "3 h ago". Older than a week says the days. */
export function formatAgo(iso: IsoDate, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60000);
  if (isNaN(minutes) || minutes < 1) {
    return sharedStrings.agoNow;
  }
  if (minutes < 60) {
    return format(sharedStrings.agoMinutes, minutes);
  }
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  return days === 0 ? format(sharedStrings.agoHours, hours) : days === 1 ? sharedStrings.agoDay : format(sharedStrings.agoDays, formatNumber(days));
}

/** "Dec 25" for the axis of a chart; `date` is a calendar date. */
export function formatDayMonth(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(cultureName, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** Short day name for charts; `date` is a calendar date such as "2026-12-25". */
export function formatDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(cultureName, { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

/** "2026-12" as "Dec 2026". */
export function formatMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(cultureName, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, number - 1, 1)));
}

export function formatNumber(value: number, maximumFractionDigits: number = 0): string {
  return new Intl.NumberFormat(cultureName, { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number | undefined): string {
  return value === undefined ? '-' : `${formatNumber(value)}%`;
}

/** Working minutes as "3 h 20 min". */
export function formatDuration(minutes: number | undefined): string {
  if (minutes === undefined) {
    return '-';
  }
  const total = Math.round(Math.abs(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) {
    return format(sharedStrings.minutesShort, rest);
  }
  return rest === 0 || hours >= 24
    ? format(sharedStrings.hoursShort, formatNumber(hours))
    : format(sharedStrings.hoursMinutesShort, hours, rest);
}

export function statusText(status: TicketStatus): string {
  return sharedStrings[`status${status}` as const];
}
export function priorityText(priority: TicketPriority): string {
  return sharedStrings[`priority${priority}` as const];
}
export function typeText(type: TicketType): string {
  return sharedStrings[`type${type}` as const];
}
export function channelText(channel: SourceChannel): string {
  return sharedStrings[`channel${channel}` as const];
}
export function availabilityText(availability: AgentAvailability): string {
  return sharedStrings[`availability${availability}` as const];
}
export function slaText(state: SlaState): string {
  return sharedStrings[`sla${state}` as const];
}
/** With the working time left, or the working time since the due date. */
export function slaDetails(state: SlaState, remainingMinutes: number | undefined): string {
  const time = formatDuration(remainingMinutes).replace(/ /g, '\u00a0');
  if (remainingMinutes !== undefined && (state === 'AtRisk' || state === 'OnTrack')) {
    return format(sharedStrings.slaTimeLeft, time);
  }
  return remainingMinutes && state === 'Breached' ? format(sharedStrings.slaOverBy, time) : slaText(state);
}
export function articleStatusText(status: ArticleStatus): string {
  return status === 'In Review' ? sharedStrings.articleInReview : sharedStrings[`article${status}` as const];
}
export function roleText(role: Role): string {
  switch (role) {
    case 'requester': return sharedStrings.roleRequester;
    case 'agent': return sharedStrings.roleAgent;
    default: return sharedStrings.roleSupervisor;
  }
}

/** Text for a reason given by `src/rules` or a service; undefined for an unknown one. */
export function ruleText(reason: string | undefined): string | undefined {
  return reason ? (sharedStrings as Record<string, string>)[`rule_${reason}`] : undefined;
}

/** Sentence for the user. `ruleTexts` lets a screen explain the broken rule (`error.rule`) in its own words. */
export function errorText(error: AppError, ruleTexts: Record<string, string> = {}): string {
  if (error.rule && ruleTexts[error.rule]) {
    return ruleTexts[error.rule];
  }
  const known = ruleText(error.rule);
  if (known) {
    return known;
  }
  switch (error.code) {
    case 'not_found': return sharedStrings.errorNotFound;
    case 'access_denied': return sharedStrings.errorAccessDenied;
    case 'conflict': return sharedStrings.errorConflict;
    case 'throttled':
      return error.retryAfterSeconds ? format(sharedStrings.errorThrottledSeconds, error.retryAfterSeconds) : sharedStrings.errorThrottled;
    case 'offline': return sharedStrings.errorOffline;
    case 'validation': return sharedStrings.errorValidation;
    case 'rule': return sharedStrings.errorRule;
    case 'not_configured': return sharedStrings.errorNotConfigured;
    default: return sharedStrings.errorUnexpected;
  }
}

/** Saves text as a file. The mark at the start tells Excel that the text is UTF-8. */
export function downloadText(fileName: string, text: string, type: string = 'text/csv'): void {
  const url = URL.createObjectURL(new Blob([text.charAt(0) === '\ufeff' ? '' : '\ufeff', text], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  // Works without adding the link to the page, which belongs to SharePoint.
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
