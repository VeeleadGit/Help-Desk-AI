/**
 * Default values and checks for the settings that the rules use. A stored value that is missing or unusable is
 * replaced by its default, and `issues` names it so that staff can see it.
 */
import { isKnownTimeZone, parseTime } from './calendar';
import type { ICalendarSettings } from './calendar';
import { NOTIFICATION_EVENTS } from './notificationTypes';
import type { NotificationEvent } from './notificationTypes';
import type { IRulePerson, TicketPriority } from './types';

export const PRIORITIES: readonly TicketPriority[] = ['Critical', 'High', 'Medium', 'Low'];

/** How much time there is. Hours and minutes are working time, a day is a whole working day. */
export interface ISlaTarget {
  value: number;
  unit: 'minutes' | 'hours' | 'days';
}
export interface IPriorityTargets {
  firstReply: ISlaTarget;
  solve: ISlaTarget;
  /** The clock runs day and night, also on weekends and holidays. */
  isAroundTheClock: boolean;
}
export type SlaTargets = Record<TicketPriority, IPriorityTargets>;

export interface IReopenSettings {
  /** Days after the solution in which the requester can open the ticket again. */
  requesterDays: number;
}

export interface IEscalationSettings {
  requesterCanEscalate: Record<TicketPriority, boolean>;
  rescheduleDays: number;
}

export type AssignmentFallback = 'Unassigned' | 'Round-Robin' | 'Supervisor';

export interface IAssignmentSettings {
  enabled: boolean;
  maxTicketsPerAgent: number;
  fallback: AssignmentFallback;
  fallbackSupervisors: IRulePerson[];
}

export interface IMergeSettings {
  enabled: boolean;
  /** Tickets in one group, including the primary ticket. Below 2 means no limit. */
  maxPerGroup: number;
}

export interface IPendingSettings {
  enabled: boolean;
  autoCloseHours: number;
  reminder1Hours: number;
  reminder2Hours: number;
}

export interface INotificationRule {
  active: boolean;
  /** Text with placeholders. Empty = the standard text. */
  message: string;
}

export interface INotificationSettings {
  rules: Record<NotificationEvent, INotificationRule>;
  /** E-mail for the same events, sent through Microsoft Graph by the browser of the person who acts. */
  sendEmail: boolean;
}

export interface IAssistantSettings {
  fileUploadLimit: number;
  storeQuestions: boolean;
  storeQuestionsDays: number;
}

export interface IAiPause {
  paused: boolean;
  by?: string;
  at?: string;
  reason?: string;
}

/** Last removal of stored assistant questions that were older than the setting allows. */
export interface IAiTextCleanup {
  lastRunAt?: string;
  by?: string;
  removed: number;
}

/** Not used since version 2.0, when the AI index was removed. */
export interface IIndexCleanup {
  itemIds: number[];
}

export interface IBranding {
  /** Empty = the product name. */
  productTitle: string;
  logoUrl: string;
  assistantName: string;
  colors: 'app' | 'site';
}

export interface IAssistantTexts {
  /** Texts shown while the assistant works. Empty = the standard texts. */
  loading: string[];
}

export interface ISchemaVersion {
  version: number;
  lastRunAt?: string;
  by?: string;
}

/** Key in HD_SystemConfig and the shape of its value. */
export interface IRuleSettings {
  sla_config: ICalendarSettings;
  sla_targets: SlaTargets;
  reopening: IReopenSettings;
  escalation: IEscalationSettings;
  auto_assignment: IAssignmentSettings;
  merge_settings: IMergeSettings;
  pending_user: IPendingSettings;
  notification_rules: INotificationSettings;
  aibot_settings: IAssistantSettings;
  ai_pause: IAiPause;
  index_cleanup: IIndexCleanup;
  ai_text_cleanup: IAiTextCleanup;
  branding: IBranding;
  assistant_texts: IAssistantTexts;
  schemaVersion: ISchemaVersion;
}
export type RuleSettingKey = keyof IRuleSettings;

function defaultNotificationRules(): Record<NotificationEvent, INotificationRule> {
  const rules: Partial<Record<NotificationEvent, INotificationRule>> = {};
  NOTIFICATION_EVENTS.forEach(event => {
    rules[event] = { active: true, message: '' };
  });
  return rules as Record<NotificationEvent, INotificationRule>;
}

/** A new object on every call, so nobody can change the defaults by accident. */
export function defaultSettings(): IRuleSettings {
  return {
    sla_config: { workStart: '09:00', workEnd: '18:00', workingDays: [1, 2, 3, 4, 5], holidays: [] },
    sla_targets: {
      Critical: { firstReply: { value: 30, unit: 'minutes' }, solve: { value: 4, unit: 'hours' }, isAroundTheClock: true },
      High: { firstReply: { value: 1, unit: 'hours' }, solve: { value: 8, unit: 'hours' }, isAroundTheClock: false },
      Medium: { firstReply: { value: 4, unit: 'hours' }, solve: { value: 2, unit: 'days' }, isAroundTheClock: false },
      Low: { firstReply: { value: 1, unit: 'days' }, solve: { value: 5, unit: 'days' }, isAroundTheClock: false }
    },
    reopening: { requesterDays: 5 },
    escalation: {
      requesterCanEscalate: { Critical: true, High: true, Medium: false, Low: false },
      rescheduleDays: 1
    },
    auto_assignment: { enabled: true, maxTicketsPerAgent: 15, fallback: 'Unassigned', fallbackSupervisors: [] },
    merge_settings: { enabled: true, maxPerGroup: 10 },
    pending_user: { enabled: true, autoCloseHours: 120, reminder1Hours: 24, reminder2Hours: 72 },
    notification_rules: { rules: defaultNotificationRules(), sendEmail: true },
    aibot_settings: { fileUploadLimit: 5, storeQuestions: false, storeQuestionsDays: 30 },
    ai_pause: { paused: false },
    index_cleanup: { itemIds: [] },
    ai_text_cleanup: { removed: 0 },
    branding: { productTitle: '', logoUrl: '', assistantName: '', colors: 'app' },
    assistant_texts: { loading: [] },
    schemaVersion: { version: 0 }
  };
}

export interface ISettingReadResult<T> {
  value: T;
  /** Paths of the parts that were replaced by a default, for example "workEnd"; "*" = the whole value. */
  issues: string[];
}

type Loose = { [name: string]: unknown };

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function isLocalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isObject(value: unknown): value is Loose {
  return typeof value === 'object' && !!value && !Array.isArray(value);
}

function isText(value: unknown): boolean {
  return typeof value === 'string';
}

/** Collects valid values from one stored object and remembers what had to be replaced. */
class Reader {
  public readonly issues: string[] = [];
  public constructor(private readonly _source: Loose, private readonly _prefix: string = '') {}

  public pick<T>(name: string, fallback: T, isValid: (value: unknown) => boolean): T {
    const value = this._source[name];
    if (isValid(value)) {
      return value as T;
    }
    this.issues.push(this._prefix + name);
    return fallback;
  }

  public text(name: string, fallback: string): string {
    return this.pick(name, fallback, isText);
  }

  /** An optional text: missing is fine, another type is not. */
  public optionalText(name: string): string | undefined {
    return this._source[name] === undefined ? undefined : this.pick<string | undefined>(name, undefined, isText);
  }

  public flag(name: string, fallback: boolean): boolean {
    return this.pick(name, fallback, value => typeof value === 'boolean');
  }

  /** A switch added in a later version: a stored value without it is complete. */
  public addedFlag(name: string, fallback: boolean): boolean {
    return this._source[name] === undefined ? fallback : this.flag(name, fallback);
  }

  public number(name: string, fallback: number, min: number): number {
    return this.pick(name, fallback, value => typeof value === 'number' && isFinite(value) && value >= min);
  }

  /** Keeps the valid members of a list. */
  public list<T>(name: string, fallback: T[], convert: (value: unknown) => T | undefined): T[] {
    const value = this._source[name];
    if (!Array.isArray(value)) {
      this.issues.push(this._prefix + name);
      return fallback;
    }
    const result = value.map(convert).filter((item): item is T => item !== undefined);
    if (result.length < value.length) {
      this.issues.push(this._prefix + name);
    }
    return result;
  }

  public child(name: string): Reader {
    const value = this._source[name];
    return new Reader(isObject(value) ? value : {}, `${this._prefix}${name}.`);
  }
}

/** Accepts 0 to 6 and, as the sample stored them, "Mon" or "Monday". */
function toWeekday(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return value >= 0 && value <= 6 && Math.floor(value) === value ? value : undefined;
  }
  const index = WEEKDAYS.indexOf(String(value).trim().toLowerCase().slice(0, 3));
  return index < 0 ? undefined : index;
}

function toPerson(value: unknown): IRulePerson | undefined {
  return isObject(value) && typeof value.email === 'string' && value.email.indexOf('@') > 0
    ? { id: typeof value.id === 'number' ? value.id : 0, name: String(value.name || value.email), email: value.email }
    : undefined;
}

/** Empty, an https address or an address on the same host. */
function isSafeImageAddress(value: unknown): boolean {
  return typeof value === 'string' && (value === '' || /^https:\/\/[^\s"'<>]+$/i.test(value) || /^\/(?!\/)[^\s"'<>]*$/.test(value));
}

function isTarget(value: unknown): boolean {
  return isObject(value) && typeof value.value === 'number' && isFinite(value.value) && value.value > 0 && ['minutes', 'hours', 'days'].indexOf(String(value.unit)) >= 0;
}

function perPriority<T>(read: (priority: TicketPriority) => T): Record<TicketPriority, T> {
  return { Critical: read('Critical'), High: read('High'), Medium: read('Medium'), Low: read('Low') };
}

type SettingReaders = { [K in RuleSettingKey]: (source: Reader, fallback: IRuleSettings[K]) => IRuleSettings[K] };

const readers: SettingReaders = {
  sla_config: (source, fallback) => {
    const isTime = (value: unknown): boolean => typeof value === 'string' && parseTime(value) !== undefined;
    let workStart = source.pick('workStart', fallback.workStart, isTime);
    let workEnd = source.pick('workEnd', fallback.workEnd, isTime);
    if ((parseTime(workEnd) || 0) <= (parseTime(workStart) || 0)) {
      source.issues.push('workEnd');
      workStart = fallback.workStart;
      workEnd = fallback.workEnd;
    }
    let workingDays = source.list('workingDays', fallback.workingDays, toWeekday);
    if (workingDays.length === 0) {
      source.issues.push('workingDays');
      workingDays = fallback.workingDays;
    }
    const holidays = source.list('holidays', fallback.holidays, value => (isLocalDate(value) ? value : undefined));
    return { workStart, workEnd, workingDays, holidays };
  },
  sla_targets: (source, fallback) => perPriority(priority => {
    const own = source.child(priority);
    const result = {
      firstReply: own.pick('firstReply', fallback[priority].firstReply, isTarget),
      solve: own.pick('solve', fallback[priority].solve, isTarget),
      isAroundTheClock: own.flag('isAroundTheClock', fallback[priority].isAroundTheClock)
    };
    source.issues.push(...own.issues);
    return result;
  }),
  reopening: (source, fallback) => ({ requesterDays: source.number('requesterDays', fallback.requesterDays, 1) }),
  escalation: (source, fallback) => {
    const flags = source.child('requesterCanEscalate');
    const requesterCanEscalate = perPriority(priority => flags.flag(priority, fallback.requesterCanEscalate[priority]));
    source.issues.push(...flags.issues);
    const rescheduleDays = source.pick('rescheduleDays', fallback.rescheduleDays,
      value => typeof value === 'number' && isFinite(value) && value > 0);
    return { requesterCanEscalate, rescheduleDays };
  },
  auto_assignment: (source, fallback) => ({
    enabled: source.flag('enabled', fallback.enabled),
    maxTicketsPerAgent: source.number('maxTicketsPerAgent', fallback.maxTicketsPerAgent, 1),
    fallback: source.pick('fallback', fallback.fallback,
      value => value === 'Unassigned' || value === 'Round-Robin' || value === 'Supervisor'),
    fallbackSupervisors: source.list('fallbackSupervisors', fallback.fallbackSupervisors, toPerson)
  }),
  merge_settings: (source, fallback) => ({
    enabled: source.flag('enabled', fallback.enabled),
    maxPerGroup: source.number('maxPerGroup', fallback.maxPerGroup, 0)
  }),
  pending_user: (source, fallback) => ({
    enabled: source.flag('enabled', fallback.enabled),
    autoCloseHours: source.number('autoCloseHours', fallback.autoCloseHours, 1),
    reminder1Hours: source.number('reminder1Hours', fallback.reminder1Hours, 1),
    reminder2Hours: source.number('reminder2Hours', fallback.reminder2Hours, 1)
  }),
  notification_rules: (source, fallback) => {
    const stored = source.child('rules');
    const rules = fallback.rules;
    NOTIFICATION_EVENTS.forEach(event => {
      const rule = stored.child(event);
      rules[event] = {
        active: rule.flag('active', rules[event].active),
        message: rule.text('message', rules[event].message)
      };
      source.issues.push(...rule.issues);
    });
    return { rules, sendEmail: source.addedFlag('sendEmail', fallback.sendEmail) };
  },
  aibot_settings: (source, fallback) => ({
    fileUploadLimit: source.number('fileUploadLimit', fallback.fileUploadLimit, 0),
    storeQuestions: source.flag('storeQuestions', fallback.storeQuestions),
    storeQuestionsDays: source.number('storeQuestionsDays', fallback.storeQuestionsDays, 1)
  }),
  ai_pause: (source, fallback) => ({
    paused: source.flag('paused', fallback.paused),
    by: source.optionalText('by'),
    at: source.optionalText('at'),
    reason: source.optionalText('reason')
  }),
  index_cleanup: (source, fallback) => ({
    itemIds: source.list('itemIds', fallback.itemIds, value => (typeof value === 'number' && value > 0 ? value : undefined))
  }),
  ai_text_cleanup: (source, fallback) => ({
    lastRunAt: source.optionalText('lastRunAt'),
    by: source.optionalText('by'),
    removed: source.number('removed', fallback.removed, 0)
  }),
  branding: (source, fallback) => ({
    productTitle: source.text('productTitle', fallback.productTitle),
    logoUrl: source.pick('logoUrl', fallback.logoUrl, isSafeImageAddress),
    assistantName: source.text('assistantName', fallback.assistantName),
    // Added later: a value saved before is complete without it.
    colors: source.optionalText('colors') === 'site' ? 'site' : fallback.colors
  }),
  assistant_texts: (source, fallback) => ({
    loading: source.list('loading', fallback.loading, value =>
      (typeof value === 'string' && value.trim() ? value.trim() : undefined))
  }),
  schemaVersion: (source, fallback) => ({
    version: source.number('version', fallback.version, 0),
    lastRunAt: source.optionalText('lastRunAt'),
    by: source.optionalText('by')
  })
};

/**
 * Completes a stored value with defaults. `undefined` (no row) is normal for a new site and not an issue.
 */
export function completeSetting<K extends RuleSettingKey>(
  key: K, stored: unknown
): ISettingReadResult<IRuleSettings[K]> {
  const fallback = defaultSettings()[key];
  if (stored === undefined) {
    return { value: fallback, issues: [] };
  }
  if (!isObject(stored)) {
    return { value: fallback, issues: ['*'] };
  }
  const reader = new Reader(stored);
  const value = readers[key](reader, fallback);
  return { value, issues: reader.issues };
}


/** Names of the fields the Configuration screen has to mark before saving; empty = everything is valid. */
export function checkSetting<K extends RuleSettingKey>(key: K, value: IRuleSettings[K]): string[] {
  const issues = completeSetting(key, value).issues.slice();
  if (key === 'pending_user') {
    const pending = value as IPendingSettings;
    if (pending.reminder2Hours <= pending.reminder1Hours) {
      issues.push('reminder2Hours');
    }
    if (pending.autoCloseHours <= pending.reminder2Hours) {
      issues.push('autoCloseHours');
    }
  }
  if (key === 'auto_assignment') {
    const assignment = value as IAssignmentSettings;
    if (assignment.fallback === 'Supervisor' && assignment.fallbackSupervisors.length === 0) {
      issues.push('fallbackSupervisors');
    }
  }
  return issues.filter((issue, index) => issues.indexOf(issue) === index);
}

export function isUsableTimeZone(timeZone: string | undefined): boolean {
  return !!timeZone && isKnownTimeZone(timeZone);
}
