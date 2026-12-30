import type { IsoDate } from '../../domain';
import type { IHostContext } from '../../shell/hostContext';
import { AiError } from '../errors';
import { compareVersions, type ISupportedVersions } from '../versions';
import type { Row } from './AzureApi';

/** Where the publisher's release files are and which key signs their list. Values: src/product.json. */
export interface IReleaseSource {
  baseUrl: string;
  /** `null` until the publisher has created the key. Without it, nothing is ever installed. */
  publicKey: JsonWebKey | null;
  /** An address that the administrator entered in HD_AppSettings. Only `https` counts. */
  readBaseUrl?: () => Promise<string | undefined>;
}

export type ReleaseFile = 'azuredeploy.json' | 'azuredeploy.update.json' | 'released-package.zip';
/** `install`: the whole template. The others replace only the program code. */
export type ReleasePurpose = 'install' | 'update' | 'previous';

export interface IAdvisory {
  id: string;
  severity: string;
  title: string;
  text: string;
  affectedVersions: string;
}

interface IReleaseEntry {
  backendVersion: string;
  contractVersion: string;
  /** Ends with a slash. */
  baseUrl: string;
  files: Record<string, { sha256: string; size: number }>;
}

/** Content of release.json, written by azure/pipeline/scripts/package-release.mjs. */
export interface IReleaseList {
  formatVersion: 1;
  sequence: number;
  issuedAt: IsoDate;
  current: IReleaseEntry;
  previous: IReleaseEntry | null;
  advisories: IAdvisory[];
  /** Newest version of the SharePoint app that customers can already get. Missing in older lists. */
  appVersion?: string;
}

export interface ICheckedRelease {
  version: string;
  sequence: number;
  issuedAt: IsoDate;
  advisories: IAdvisory[];
  /** Compiled Bicep. The app sends exactly this checked text to Azure. */
  template: Row;
  /** Address of the template. Azure loads the program code from the same folder. */
  templateUrl: string;
}

const TIME_LIMIT_MS = 60000;
const MAX_BYTES = 60 * 1024 * 1024;

/**
 * Reads the signed release list and the files behind it, after an administrator's click.
 * A signature that does not fit, an older list than already seen or a changed file means: nothing is started.
 * Limit: the template is sent as it was checked, but Azure loads the program code itself a moment later.
 */
export class ReleaseService {
  public constructor(private readonly _host: Pick<IHostContext, 'fetch'>, private readonly _source: IReleaseSource) {}

  public get isAvailable(): boolean {
    return !!this._source.publicKey;
  }

  public async readList(lastSequence: number): Promise<IReleaseList> {
    const { publicKey, readBaseUrl } = this._source;
    if (!publicKey) {
      throw new AiError('release_no_key');
    }
    const own = await readBaseUrl?.().catch(() => undefined);
    const baseUrl = own && /^https:\/\/[^\s?#]+$/i.test(own) ? own : this._source.baseUrl;
    const base = baseUrl.replace(/\/+$/, '');
    const [content, signature] = await Promise.all([this._download(`${base}/release.json`), this._download(`${base}/release.json.sig`)]);
    if (!(await isSignatureValid(content, signature, publicKey))) {
      throw new AiError('release_signature');
    }
    const list = parseList(content);
    if (list.sequence < lastSequence) {
      throw new AiError('release_older');
    }
    return list;
  }

  /** Downloads the files of the run and compares each one with its hash in the signed list. */
  public async check(list: IReleaseList, purpose: ReleasePurpose, supported: ISupportedVersions): Promise<ICheckedRelease> {
    const entry = purpose === 'previous' ? list.previous : list.current;
    if (!entry) {
      throw new AiError('release_format');
    }
    if (entry.contractVersion.split('.')[0] !== supported.contract.split('.')[0] || compareVersions(entry.backendVersion, supported.minimumBackend) < 0) {
      throw new AiError('release_unsupported');
    }
    const templateName: ReleaseFile = purpose === 'install' ? 'azuredeploy.json' : 'azuredeploy.update.json';
    const names: ReleaseFile[] = [templateName, 'released-package.zip'];
    const [content] = await Promise.all(names.map(async name => {
      const expected = entry.files[name];
      if (!expected || !/^[0-9a-f]{64}$/.test(expected.sha256) || expected.size > MAX_BYTES) {
        throw new AiError('release_format');
      }
      const file = await this._download(`${entry.baseUrl}${name}`);
      if (file.byteLength !== expected.size || (await sha256(file)) !== expected.sha256) {
        throw new AiError('release_hash');
      }
      return file;
    }));
    return {
      version: entry.backendVersion,
      sequence: list.sequence,
      issuedAt: list.issuedAt,
      advisories: list.advisories,
      template: parseTemplate(content),
      templateUrl: `${entry.baseUrl}${templateName}`
    };
  }

  private async _download(url: string): Promise<ArrayBuffer> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIME_LIMIT_MS);
    try {
      const response = await this._host.fetch(url, { signal: abort.signal });
      if (!response.ok) {
        throw new AiError('release_unreachable', { status: response.status });
      }
      if (response.arrayBuffer) {
        return await response.arrayBuffer();
      }
      return bytesOf(await response.text());
    } catch (error) {
      throw error instanceof AiError ? error : new AiError('release_unreachable');
    } finally {
      clearTimeout(timer);
    }
  }
}

export function resourceGroupUrl(tenantId: string, subscriptionId: string, resourceGroup: string): string {
  return `https://portal.azure.com/#@${encodeURIComponent(tenantId)}/resource/subscriptions/${encodeURIComponent(subscriptionId)}`
    + `/resourceGroups/${encodeURIComponent(resourceGroup)}/overview`;
}

/** Page of the SharePoint admin center where the API requests are approved. */
export function apiAccessUrl(sharePointOrigin: string): string {
  return `${sharePointOrigin.replace(/^(https:\/\/[a-z0-9-]+)\.sharepoint\.com$/i, '$1-admin.sharepoint.com')}/_layouts/15/online/AdminHome.aspx#/webApiPermissionManagement`;
}

/** ECDSA P-256 with SHA-256 over the exact bytes; the signature is base64 of the raw 64 bytes. */
async function isSignatureValid(content: ArrayBuffer, signature: ArrayBuffer, publicKey: JsonWebKey): Promise<boolean> {
  try {
    const raw = Uint8Array.from(atob(new TextDecoder().decode(signature).trim()), letter => letter.charCodeAt(0));
    const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
    const { kty, crv, x, y } = publicKey;
    const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, algorithm, false, ['verify']);
    return raw.length === 64 && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, new Uint8Array(content));
  } catch {
    return false;
  }
}

async function sha256(content: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(content));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function bytesOf(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function parseTemplate(content: ArrayBuffer): Row {
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)) as Row | null;
    if (value && Array.isArray(value.resources) || value && typeof value.resources === 'object' && value.resources !== null) {
      return value;
    }
  } catch {
    // Told below.
  }
  throw new AiError('release_format');
}

function parseList(content: ArrayBuffer): IReleaseList {
  let value: Partial<IReleaseList> | null;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)) as Partial<IReleaseList> | null;
  } catch {
    throw new AiError('release_format');
  }
  if (!value || value.formatVersion !== 1 || !Number.isSafeInteger(value.sequence) || typeof value.issuedAt !== 'string'
    || !isEntry(value.current) || (value.previous && !isEntry(value.previous)) || !Array.isArray(value.advisories)) {
    throw new AiError('release_format');
  }
  const { appVersion } = value;
  const text = (item: unknown): string => (typeof item === 'string' ? item.slice(0, 2000) : '');
  return {
    ...(typeof appVersion === 'string' && /^\d{1,5}(\.\d{1,5}){1,3}$/.test(appVersion) ? { appVersion } : {}),
    formatVersion: 1, sequence: value.sequence as number, issuedAt: value.issuedAt, current: value.current, previous: value.previous ?? null,
    // Plain text: React shows it as such.
    advisories: value.advisories.slice(0, 20).map(item => ({
      id: text(item?.id), severity: text(item?.severity), title: text(item?.title), text: text(item?.text), affectedVersions: text(item?.affectedVersions)
    }))
  };
}

function isEntry(entry: IReleaseEntry | null | undefined): entry is IReleaseEntry {
  return !!entry && /^\d+(\.\d+){1,3}$/.test(String(entry.backendVersion)) && /^\d+\.\d+$/.test(String(entry.contractVersion))
    && /^https:\/\/[^\s?#@]+\/$/.test(String(entry.baseUrl)) && typeof entry.files === 'object' && entry.files !== null;
}
