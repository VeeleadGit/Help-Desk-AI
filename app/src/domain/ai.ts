import type { IDateRange, IPageRequest, IPerson, IsoDate } from './common';

export type AiSessionOutcome =
  | 'open'
  | 'solved'
  | 'not_helpful'
  | 'reported_harmful'
  | 'ticket_created'
  | 'not_found'
  | 'blocked'
  | 'limit'
  | 'error';
export const AI_SESSION_OUTCOMES: readonly AiSessionOutcome[] = [
  'open', 'solved', 'not_helpful', 'reported_harmful', 'ticket_created', 'not_found', 'blocked', 'limit', 'error'
];

/** One row of HD_AIResolutionLog. Question and answer are empty unless question storage is on. */
export interface IAiSession {
  id: number;
  sessionId: string;
  requester: IPerson;
  startedAt: IsoDate;
  endedAt?: IsoDate;
  outcome: AiSessionOutcome;
  question: string;
  answer: string;
  reason: string;
  requestId: string;
  ticketNumber: string;
}

export interface IAiSessionInput {
  sessionId: string;
  outcome: AiSessionOutcome;
  question?: string;
  answer?: string;
  reason?: string;
  requestId?: string;
  ticketNumber?: string;
}

export interface IAiSessionQuery extends IPageRequest {
  range?: IDateRange;
  outcomes?: AiSessionOutcome[];
}

/** Rows of HD_AIConnection. Addresses and IDs only, never a key. The `ai` area owns the shape of each value. */
export type AiConnectionKey = 'connection' | 'state' | 'setup' | 'consent' | 'lastTest' | 'sources';

/** A document library of a SharePoint site that the helpdesk uses as knowledge. Its documents and rights stay in SharePoint. */
export interface IKnowledgeSource {
  /** Host name, site collection and web, as Microsoft Graph writes a site. */
  siteId: string;
  siteTitle: string;
  siteUrl: string;
  libraryId: string;
  libraryTitle: string;
  libraryUrl: string;
  addedBy: string;
  addedAt: IsoDate;
}
export const MAX_KNOWLEDGE_SOURCES = 10;

export interface ISiteLibrary {
  id: string;
  title: string;
  url: string;
  documents: number;
}
/** A document of a knowledge source, found by SharePoint search. */
export interface ISourceDocument {
  title: string;
  url: string;
  /** The site that holds it. */
  siteUrl: string;
  modifiedAt?: IsoDate;
}
export interface IDocumentContent {
  kind: 'html' | 'text';
  content: string;
}

/** What an address leads to: a site with its libraries, and the library that the address names. */
export interface IInspectedSite {
  siteId: string;
  title: string;
  url: string;
  libraries: ISiteLibrary[];
  chosenId?: string;
}

/**
 * Rows of HD_AppSettings (column Title). `FunctionAppUrl` and `ReleaseBaseUrl` are read by the app; the others are
 * written after the Azure setup so that an administrator can see what the app is connected to. Never a key or secret.
 */
export const APP_SETTING_KEYS = [
  'FunctionAppUrl', 'PrepareEndpoint', 'AskEndpoint', 'HealthEndpoint', 'ConnectionTestEndpoint',
  'SettingsEndpoint', 'ApiAppId', 'ApiResource', 'TenantId', 'SubscriptionId', 'ResourceGroup',
  'Region', 'BackendVersion', 'ReleaseBaseUrl'
] as const;
export type AppSettingKey = (typeof APP_SETTING_KEYS)[number];
export type AppSettingValues = Partial<Record<AppSettingKey, string>>;

export const APP_SETTING_DESCRIPTIONS: Record<AppSettingKey, string> = {
  FunctionAppUrl: 'Address of the Azure Function app, such as https://name.azurewebsites.net. The app calls this address. A change takes effect when an admin next opens the app.',
  PrepareEndpoint: 'For information: turns a question into search words and reads its files.',
  AskEndpoint: 'For information: where a question and the matching parts of articles are sent.',
  HealthEndpoint: 'For information: open it to see whether the backend runs.',
  ConnectionTestEndpoint: 'For information: used by "Verify connection".',
  SettingsEndpoint: 'For information: state and limits of the assistant.',
  ApiAppId: 'For information: application ID of the API in Microsoft Entra ID.',
  ApiResource: 'For information: the resource for which the app gets its token.',
  TenantId: 'For information: Microsoft Entra tenant.',
  SubscriptionId: 'For information: Azure subscription of the backend.',
  ResourceGroup: 'For information: Azure resource group of the backend.',
  Region: 'For information: main Azure region.',
  BackendVersion: 'For information: version of the installed backend.',
  ReleaseBaseUrl: 'Address of the release list and Azure templates. Empty = the address built into the app. The address must be public, and the files must be signed by the publisher.'
};

/** The rows that follow from the address of the Function app. The paths are fixed by the API contract. */
export function endpointValues(url: string): AppSettingValues {
  const at = (path: string): string => (url ? `${url}${path}` : '');
  return {
    FunctionAppUrl: url, PrepareEndpoint: at('/api/prepare'), AskEndpoint: at('/api/ask'), HealthEndpoint: at('/api/health'), ConnectionTestEndpoint: at('/api/connection-test'),
    SettingsEndpoint: at('/api/settings')
  };
}
