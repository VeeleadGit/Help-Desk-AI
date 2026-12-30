import type { IHostContext, IHostResponse } from '../../shell/hostContext';
import { type ICallOptions, limited, requestToken } from '../AiClient';
import { AiError } from '../errors';

export const ARM = 'https://management.azure.com';
/** Milliseconds. An object, so that tests need not wait. */
export const AZURE_TIMES = { call: 60000, firstPause: 2000, poll: 15000, registration: 5000, backendStart: 15 * 60000, follow: 2 * 3600000 };
const ATTEMPTS = 5;
const MAX_PAGES = 10;
const TEMPORARY = [408, 429, 500, 502, 503, 504];

export type Row = Record<string, unknown>;
type Method = 'GET' | 'POST' | 'PUT';

/** Calls Azure Resource Manager as the signed-in person and with this person's rights. The token goes to this one address only. */
export class AzureApi {
  public constructor(private readonly _host: Pick<IHostContext, 'fetch' | 'getAccessToken'>) {}

  /** Gets a token, so it may open a sign-in page: call it only after a user action. */
  public async open(options: ICallOptions = {}): Promise<AzureSession> {
    try {
      return new AzureSession(this._host, await requestToken(this._host, ARM, options), options.signal);
    } catch (error) {
      // The same refusals as for the assistant's API, but another request has to be approved.
      throw error instanceof AiError && (error.problem === 'token_not_approved' || error.problem === 'token_api_not_found')
        ? new AiError('azure_not_approved', { backendCode: error.backendCode }) : error;
    }
  }
}

/** One token, for the calls that follow one click. */
export class AzureSession {
  public constructor(private readonly _host: Pick<IHostContext, 'fetch'>, private readonly _token: string, public readonly signal?: AbortSignal) {}

  /** `undefined`: it does not exist. */
  public get(path: string): Promise<Row | undefined> {
    return this._call('GET', `${ARM}${path}`);
  }

  /** Every call that the app sends may be repeated without a second effect: groups, registrations, checks and named deployments. */
  public async send(method: 'POST' | 'PUT', path: string, body: Row = {}): Promise<Row> {
    const answer = await this._call(method, `${ARM}${path}`, body);
    if (!answer) {
      throw new AiError('azure_refused', { status: 404, backendCode: 'NotFound' });
    }
    return answer;
  }

  public async getAll(path: string): Promise<Row[]> {
    const rows: Row[] = [];
    let url = `${ARM}${path}`;
    for (let page = 0; url && page < MAX_PAGES; page++) {
      const body: Row = (await this._call('GET', url)) ?? {};
      if (Array.isArray(body.value)) {
        rows.push(...body.value.map(objectOf));
      }
      const next = textOf(body.nextLink);
      // The token goes to Azure only, whatever the answer says.
      url = next.indexOf(`${ARM}/`) === 0 ? next : '';
    }
    return rows;
  }

  /** A temporary problem is tried again, five times at most. */
  private async _call(method: Method, url: string, body?: Row): Promise<Row | undefined> {
    for (let attempt = 1; ; attempt++) {
      const answer = await this._send(method, url, body);
      const status = answer?.response.status;
      if (answer?.response.ok) {
        const content = parse(answer.text);
        // Some confirmations have no text.
        if (!content && (method === 'GET' || answer.text.trim())) {
          throw new AiError('azure_unavailable', { status });
        }
        return content ?? {};
      }
      if (status === 404) {
        return undefined;
      }
      if (status === 401) {
        throw new AiError('token_sign_in', { status });
      }
      if (status !== undefined && TEMPORARY.indexOf(status) < 0) {
        const { code, message } = failureOf(parse(answer?.text ?? '') ?? {});
        throw method === 'GET'
          ? new AiError(status === 403 ? 'azure_no_access' : 'azure_unavailable', { status, backendCode: `HTTP ${status}` })
          : new AiError(status === 403 ? 'azure_no_role' : 'azure_refused', { status, backendCode: code || `HTTP ${status}`, detail: message });
      }
      if (attempt >= ATTEMPTS) {
        throw new AiError('azure_unavailable', { status, backendCode: status === undefined ? undefined : `HTTP ${status}` });
      }
      await pause(AZURE_TIMES.firstPause * 2 ** (attempt - 1), this.signal);
    }
  }

  /** `undefined`: no answer. */
  private async _send(method: Method, url: string, body?: Row): Promise<{ response: IHostResponse; text: string } | undefined> {
    const abort = new AbortController();
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${this._token}` };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }
    const work = async (): Promise<{ response: IHostResponse; text: string }> => {
      const response = await this._host.fetch(url, { method, headers, body: body && JSON.stringify(body), signal: abort.signal });
      return { response, text: await response.text() };
    };
    try {
      return await limited(work(), AZURE_TIMES.call, this.signal, () => new AiError('time_out'));
    } catch (caught) {
      abort.abort();
      if (caught instanceof AiError && caught.problem === 'cancelled') {
        throw caught;
      }
      return undefined;
    }
  }
}

/** Waits, and stops at once when the person leaves. */
export function pause(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return limited(new Promise<void>(resolve => { setTimeout(resolve, milliseconds); }), milliseconds + 60000, signal, () => new AiError('time_out'));
}

/** The innermost message says what really happened; the outer ones only say that something failed. */
export function failureOf(owner: Row): { code: string; message: string } {
  let error = objectOf(owner.error);
  for (let depth = 0; depth < 10 && Array.isArray(error.details) && error.details.length > 0; depth++) {
    error = objectOf(error.details[0]);
  }
  const code = textOf(error.code);
  return { code: /^[A-Za-z0-9_.]{1,80}$/.test(code) ? code : '', message: textOf(error.message).replace(/\s+/g, ' ').slice(0, 400) };
}

function parse(text: string): Row | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Row : undefined;
  } catch {
    return undefined;
  }
}

export const groupPath = (subscriptionId: string, name: string): string => `/subscriptions/${encodeURIComponent(subscriptionId)}/resourceGroups/${encodeURIComponent(name)}`;
export const deploymentPath = ({ subscriptionId, resourceGroup, deployment }: { subscriptionId: string; resourceGroup: string; deployment: string }): string =>
  `${groupPath(subscriptionId, resourceGroup)}/providers/Microsoft.Resources/deployments/${encodeURIComponent(deployment)}`;
export const objectOf = (value: unknown): Row => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Row) : {});
export const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
export const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
