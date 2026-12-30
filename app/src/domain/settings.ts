import type { IPerson, IsoDate } from './common';
import type { NotificationEvent } from './notification';
import type { TicketPriority } from './ticket';

export interface ISlaConfig {
  /** 24-hour time, "09:00". */
  workStart: string;
  workEnd: string;
  /** 0 = Sunday to 6 = Saturday. */
  workingDays: number[];
  /** Local calendar dates, "2026-12-25". */
  holidays: string[];
}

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

export interface INotificationRule {
  active: boolean;
  /** Text with placeholders such as [Ticket ID]. Empty = the standard text. */
  message: string;
}

export interface INotificationSettings {
  rules: Record<NotificationEvent, INotificationRule>;
  /** E-mail for the same events, sent through Microsoft Graph by the browser of the person who acts. */
  sendEmail: boolean;
}

export type AssignmentFallback = 'Unassigned' | 'Round-Robin' | 'Supervisor';

export interface IAssignmentSettings {
  enabled: boolean;
  maxTicketsPerAgent: number;
  fallback: AssignmentFallback;
  fallbackSupervisors: IPerson[];
}

export interface IMergeSettings {
  enabled: boolean;
  maxPerGroup: number;
}

export interface IPendingSettings {
  enabled: boolean;
  autoCloseHours: number;
  reminder1Hours: number;
  reminder2Hours: number;
}

export interface IAssistantSettings {
  fileUploadLimit: number;
  storeQuestions: boolean;
  storeQuestionsDays: number;
}

export interface IAiPause {
  paused: boolean;
  by?: string;
  at?: IsoDate;
  reason?: string;
}

/** `app`: navy of the product. `site`: the main colour of the SharePoint site. */
export type BrandColors = 'app' | 'site';

export interface IBranding {
  /** Empty = the product name. */
  productTitle: string;
  /** Address of an image on the customer's SharePoint host. */
  logoUrl: string;
  assistantName: string;
  colors: BrandColors;
}

export interface IAssistantTexts {
  /** Texts shown while the assistant works. Empty = the standard texts. */
  loading: string[];
}

export interface ISchemaVersion {
  version: number;
  lastRunAt?: IsoDate;
  by?: string;
}

/** Attached files that requesters can still read, although their article is withdrawn. */
export interface ILeftFiles {
  articleKey: string;
  title: string;
  fileNames: string[];
}

/** What is left to do after a withdrawal. */
export interface IIndexCleanup {
  /** Not used since version 2.0, when the AI index was removed. Older versions of the app expect the field. */
  itemIds: number[];
  /** Kept when a caller leaves it out. */
  files?: ILeftFiles[];
}

/** Last removal of stored questions that are older than `storeQuestionsDays`. Written by the AI log service. */
export interface IAiTextCleanup {
  lastRunAt?: IsoDate;
  by?: string;
  removed: number;
}

/** Key in HD_SystemConfig and the shape of its JSON value. */
export interface ISettingsMap {
  sla_config: ISlaConfig;
  sla_targets: SlaTargets;
  reopening: IReopenSettings;
  escalation: IEscalationSettings;
  notification_rules: INotificationSettings;
  auto_assignment: IAssignmentSettings;
  merge_settings: IMergeSettings;
  pending_user: IPendingSettings;
  aibot_settings: IAssistantSettings;
  ai_pause: IAiPause;
  index_cleanup: IIndexCleanup;
  ai_text_cleanup: IAiTextCleanup;
  branding: IBranding;
  assistant_texts: IAssistantTexts;
  schemaVersion: ISchemaVersion;
}
export type SettingKey = keyof ISettingsMap;

/** Time zone of the data site, taken from its regional settings and shown read-only. */
export interface ISiteTimeZone {
  /** IANA name when it can be worked out, for example "Europe/Berlin". */
  id: string;
  label: string;
}
