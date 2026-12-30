import { AiError } from './errors';

/**
 * Two texts between the app and the Bicep template: `<prefix>.<base64 of JSON>.<number of characters in the middle part>`.
 * The app writes HDIN1 as a parameter of the template and reads HDAI1 from its outputs. Nobody sees or copies them; neither is secret.
 */
export interface IInstallCode {
  v: 1;
  tenantId: string;
  appId: string;
  siteId: string;
  libraryId: string;
  /** `https://<tenant>.sharepoint.com` */
  origin: string;
}

export interface IConnectionCode {
  v: 1;
  /** `https://<host>` */
  endpoint: string;
  tenantId: string;
  appId: string;
  siteId: string;
  libraryId: string;
  /** Object ID of the managed identity. */
  identityId: string;
  subscriptionId: string;
  resourceGroup: string;
  region: string;
  backend: string;
  contract: string;
}

/** What the codes must belong to: read from SharePoint, never from a list row. */
export interface IExpectedPlace {
  tenantId: string;
  siteId: string;
  libraryId: string;
  sharePointOrigin: string;
  /** Application ID of the publisher, from product.json. */
  appId?: string;
}

const MAX_LENGTH = 8000;
export const GUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const SITE_ID = /^[a-z0-9-]+\.sharepoint\.com,[0-9a-f-]{36},[0-9a-f-]{36}$/i;
/** `https`, no user name, port, path, query or trailing dot. Letters of other scripts do not match. */
const BACKEND_ADDRESS = /^https:\/\/((?:[a-z0-9-]+\.)+azurewebsites\.net)$/i;
const SHAREPOINT_ORIGIN = /^https:\/\/[a-z0-9-]+\.sharepoint\.com$/i;
/**
 * Letters and digits of all languages, as Azure allows them (`Char.IsLetterOrDigit`), not only of English. A final period is not allowed.
 * learn.microsoft.com/azure/azure-resource-manager/management/resource-name-rules, read on 26 December 2026.
 */
export const RESOURCE_GROUP = /^[-_.()\p{L}\p{Nd}]{0,89}[-_()\p{L}\p{Nd}]$/u;
const REGION = /^[a-z0-9]{3,40}$/i;
const VERSION = /^\d{1,5}(\.\d{1,5}){1,3}$/;

export function encodeCode(prefix: 'HDIN1' | 'HDAI1', value: IInstallCode | IConnectionCode): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const middle = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
  return `${prefix}.${middle}.${middle.length}`;
}

export function createInstallCode(place: IExpectedPlace, appId: string): string {
  const value: IInstallCode = {
    v: 1, tenantId: place.tenantId, appId, siteId: place.siteId, libraryId: place.libraryId, origin: place.sharePointOrigin
  };
  checkInstallFields(value, place);
  return encodeCode('HDIN1', value);
}

/** Tells whether a run of the template belongs to this place. */
export function readInstallCode(text: string, place: IExpectedPlace): IInstallCode {
  const value = forThisSite(decode('HDIN1', text) as unknown as IInstallCode, place);
  checkInstallFields(value, place);
  return value;
}

/** Checks 1 to 3 of the design. The first failure stops; nothing is sent anywhere. */
export function readConnectionCode(text: string, place: IExpectedPlace): IConnectionCode {
  const value = forThisSite(decode('HDAI1', text) as unknown as IConnectionCode, place);
  checkConnectionFields(value, place);
  return value;
}

const NONE = '00000000-0000-0000-0000-000000000000';

/**
 * An installation from the direct link (azure/infra/direct.bicep) serves every helpdesk site of one SharePoint and names zeros
 * instead of a site and a library. It gets the values of this site, but only when the SharePoint host is the same; tenant,
 * application and address are checked afterwards as always. The stored row never holds zeros, so there they stay an error.
 */
function forThisSite<T extends IInstallCode | IConnectionCode>(value: T, place: IExpectedPlace): T {
  const anySite = `${place.siteId.split(',')[0]},${NONE},${NONE}`;
  const isForAll = typeof value.siteId === 'string' && same(value.siteId, anySite) && value.libraryId === NONE;
  return isForAll ? { ...value, siteId: place.siteId, libraryId: place.libraryId } : value;
}

/** The same checks for the stored row, which a site owner can edit. They run at every page load. */
export function checkConnectionFields(value: IConnectionCode, place: IExpectedPlace): void {
  demandFields(value, {
    tenantId: GUID, appId: GUID, siteId: SITE_ID, libraryId: GUID, identityId: GUID, subscriptionId: GUID, resourceGroup: RESOURCE_GROUP,
    region: REGION, backend: VERSION, contract: VERSION
  });
  if (typeof value.endpoint !== 'string') {
    throw new AiError('code_fields', { backendCode: 'endpoint' });
  }
  checkPlace(value, place);
  if (!hostOf(value.endpoint)) {
    throw new AiError('code_address');
  }
}

function checkInstallFields(value: IInstallCode, place: IExpectedPlace): void {
  demandFields(value, { tenantId: GUID, appId: GUID, siteId: SITE_ID, libraryId: GUID, origin: SHAREPOINT_ORIGIN });
  checkPlace(value, place);
  if (!same(value.origin, place.sharePointOrigin)) {
    throw new AiError('code_origin');
  }
}

/** Host name of a permitted backend address, or undefined. */
export function hostOf(endpoint: string): string | undefined {
  return BACKEND_ADDRESS.exec(endpoint)?.[1].toLowerCase();
}

/**
 * The one place that decides for which API the app gets its token: the application ID of the publisher, never a value from a list.
 * The token has version 2, so its audience is this ID. It goes only to an address that passed `checkConnectionFields`.
 */
export function buildApiResource(appId: string): string {
  if (!GUID.test(appId)) {
    throw new AiError('app_id_missing');
  }
  return appId.toLowerCase();
}

function decode(prefix: 'HDIN1' | 'HDAI1', text: string): Record<string, unknown> {
  if (text.length > MAX_LENGTH) {
    throw new AiError('code_too_long');
  }
  // Mail programs add line breaks, people add quotes.
  const clean = text.replace(/[\s\u200b\ufeff"'`\u2018\u2019\u201c\u201d]/g, '');
  if (!clean) {
    throw new AiError('code_empty');
  }
  const parts = clean.split('.');
  if (/^(HDIN1|HDAI1)$/.test(parts[0]) && parts[0] !== prefix) {
    throw new AiError('code_wrong_kind');
  }
  const isNewer = /^HD(IN|AI)\d+$/.exec(parts[0]);
  if (isNewer && isNewer[1] === prefix.slice(2, 4) && parts[0] !== prefix) {
    throw new AiError('code_version');
  }
  if (parts.length !== 3 || parts[0] !== prefix || parts[2] !== String(parts[1].length)) {
    throw new AiError('code_incomplete');
  }
  let value: unknown;
  try {
    const bytes = Uint8Array.from(atob(parts[1]), letter => letter.charCodeAt(0));
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AiError('code_unreadable');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AiError('code_unreadable');
  }
  const record = value as Record<string, unknown>;
  if (record.v !== 1) {
    throw new AiError(typeof record.v === 'number' ? 'code_version' : 'code_fields');
  }
  return record;
}

function demandFields(value: object, formats: Record<string, RegExp>): void {
  const record = value as Record<string, unknown>;
  const wrong = Object.keys(formats).find(name => typeof record[name] !== 'string' || !formats[name].test(record[name] as string));
  if (wrong) {
    // The name of the value, never the value itself.
    throw new AiError('code_fields', { backendCode: wrong });
  }
}

function checkPlace(value: { tenantId: string; siteId: string; libraryId: string; appId: string }, place: IExpectedPlace): void {
  if (!same(value.tenantId, place.tenantId)) {
    throw new AiError('code_tenant');
  }
  if (!same(value.siteId, place.siteId)) {
    throw new AiError('code_site');
  }
  if (!same(value.libraryId, place.libraryId)) {
    throw new AiError('code_library');
  }
  if (place.appId && !same(value.appId, place.appId)) {
    throw new AiError('code_app');
  }
}

function same(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
