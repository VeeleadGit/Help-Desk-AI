import type { IHostContext, IHostResponse } from '../shell/hostContext';
import { buildApiResource, hostOf } from './codes';
import type {
  AskRequest, AskResponse, BackendSettings, BackendSettingsUpdate, ConnectionTest, Health, PrepareRequest, PrepareResponse
} from './contract';
import { AiError, type AiProblem, tokenError } from './errors';

const SECOND = 1000;
/** The app stops waiting here. The backend itself stops earlier, so its own message normally arrives first. */
export const TIME_LIMITS = {
  health: 10 * SECOND, connectionTest: 65 * SECOND, prepare: 30 * SECOND, prepareWithFiles: 60 * SECOND, ask: 30 * SECOND, settings: 20 * SECOND, token: 120 * SECOND
};

export interface ICallOptions {
  signal?: AbortSignal;
  /** From a Conditional Access challenge, after the user clicked "Sign in". */
  claims?: string;
}

interface IRequest extends ICallOptions {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  timeLimit: number;
  /** `false` only for the health check. */
  needsToken?: boolean;
}

/**
 * Client of the backend in the customer's Azure subscription; one method per operation of the API contract.
 * Every method sends exactly one request and never repeats it. All failures are `AiError`.
 * Call it only after a user action: getting the token can lead to a sign-in page.
 */
export class AiClient {
  private readonly _base: string;
  private readonly _resource: string;

  public constructor(private readonly _host: Pick<IHostContext, 'fetch' | 'getAccessToken'>, endpoint: string, appId: string) {
    const host = hostOf(endpoint);
    if (!host) {
      throw new AiError('code_address');
    }
    this._base = `https://${host}`;
    this._resource = buildApiResource(appId);
  }

  /** Anonymous. */
  public async getHealth(options: ICallOptions = {}): Promise<Health> {
    const value = await this._call<Health>('/api/health', { ...options, timeLimit: TIME_LIMITS.health, needsToken: false });
    if (typeof value.backend_version !== 'string' || typeof value.contract_version !== 'string' || typeof value.min_client_version !== 'string') {
      throw new AiError('not_our_backend');
    }
    return value;
  }

  public async testConnection(options: ICallOptions = {}): Promise<ConnectionTest> {
    const value = await this._call<ConnectionTest>('/api/connection-test', { ...options, timeLimit: TIME_LIMITS.connectionTest });
    return demand(value, Array.isArray(value.parts) && typeof value.overall === 'string');
  }

  /** Search words for SharePoint, and what the files of the question show. */
  public async prepare(request: PrepareRequest, options: ICallOptions = {}): Promise<PrepareResponse> {
    const value = await this._call<PrepareResponse>('/api/prepare', {
      ...options, method: 'POST', body: request, timeLimit: request.attachments?.length ? TIME_LIMITS.prepareWithFiles : TIME_LIMITS.prepare
    });
    return demand(value, typeof value.outcome === 'string' && Array.isArray(value.search_words));
  }

  /** The answer comes only from the passages in the request. */
  public async ask(request: AskRequest, options: ICallOptions = {}): Promise<AskResponse> {
    const value = await this._call<AskResponse>('/api/ask', { ...options, method: 'POST', body: request, timeLimit: TIME_LIMITS.ask });
    // An unknown status is a failure and not "nothing found".
    return demand(value, value.status === 'answered' || value.status === 'not_found');
  }

  public async getSettings(options: ICallOptions = {}): Promise<BackendSettings> {
    const value = await this._call<BackendSettings>('/api/settings', { ...options, timeLimit: TIME_LIMITS.settings });
    return demand(value, typeof value.state === 'string');
  }

  public async updateSettings(change: BackendSettingsUpdate, options: ICallOptions = {}): Promise<BackendSettings> {
    const value = await this._call<BackendSettings>('/api/settings', { ...options, method: 'PUT', body: change, timeLimit: TIME_LIMITS.settings });
    return demand(value, typeof value.state === 'string');
  }

  private async _call<T extends object>(path: string, request: IRequest): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (request.needsToken !== false) {
      headers.Authorization = `Bearer ${await requestToken(this._host, this._resource, request)}`;
    }
    if (request.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const { response, text } = await this._send(path, request, headers);
    if (!response.ok) {
      throw errorOf(response.status, text);
    }
    const value = parseObject(text);
    if (!value) {
      throw new AiError(request.needsToken === false ? 'not_our_backend' : 'unavailable', { status: response.status });
    }
    return value as T;
  }

  private async _send(path: string, request: IRequest, headers: Record<string, string>): Promise<{ response: IHostResponse; text: string }> {
    const abort = new AbortController();
    const work = async (): Promise<{ response: IHostResponse; text: string }> => {
      const response = await this._host.fetch(`${this._base}${path}`, {
        method: request.method ?? 'GET', headers, body: request.body === undefined ? undefined : JSON.stringify(request.body), signal: abort.signal
      });
      return { response, text: await response.text() };
    };
    try {
      return await limited(work(), request.timeLimit, request.signal, () => new AiError('time_out'));
    } catch (caught) {
      abort.abort();
      if (caught instanceof AiError) {
        throw caught;
      }
      // The browser gives no detail about a refused redirect, a missing CORS header or a wrong name.
      throw new AiError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable');
    }
  }
}

/** Can open a sign-in page: call it only after a user action. */
export async function requestToken(host: Pick<IHostContext, 'getAccessToken'>, resource: string, { claims, signal }: ICallOptions = {}): Promise<string> {
  if (signal?.aborted) {
    throw new AiError('cancelled');
  }
  let token: string;
  try {
    token = await limited(host.getAccessToken(resource, claims), TIME_LIMITS.token, signal, () => new AiError('token_sign_in'));
  } catch (caught) {
    throw tokenError(caught);
  }
  if (!token) {
    throw new AiError('token_failed');
  }
  return token;
}

/** Ends the waiting after the limit or when the user cancels, also if the work itself does not react. */
export function limited<T>(work: Promise<T>, milliseconds: number, signal: AbortSignal | undefined, timeOut: () => AiError): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => finish(() => reject(new AiError('cancelled')));
    const timer = setTimeout(() => finish(() => reject(timeOut())), milliseconds);
    const finish = (settle: () => void): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      settle();
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort);
    work.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
  });
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function demand<T>(value: T, isUsable: boolean): T {
  if (!isUsable) {
    throw new AiError('unavailable');
  }
  return value;
}

const PROBLEMS: Record<string, AiProblem> = {
  interaction_required: 'sign_in', token_missing: 'sign_in', token_expired: 'sign_in', token_invalid: 'access_refused',
  role_missing: 'admin_role_missing', ai_off: 'ai_off', ai_admins_only: 'ai_off',
  user_daily_limit: 'user_limit', monthly_limit: 'monthly_limit', not_configured: 'backend_not_configured',
  limit_above_ceiling: 'limit_above_ceiling', time_limit: 'time_out'
};

/** The platform can answer before our code, so the body may be empty or HTML. */
function errorOf(status: number, text: string): AiError {
  const body = parseObject(text) ?? {};
  const code = typeof body.code === 'string' && /^[a-z_]{1,60}$/.test(body.code) ? body.code : undefined;
  const seconds = body.retry_after_seconds;
  return new AiError((code && PROBLEMS[code]) || byStatus(status), {
    status,
    backendCode: code,
    reference: typeof body.request_id === 'string' ? body.request_id : undefined,
    retryAfterSeconds: typeof seconds === 'number' && seconds >= 0 ? seconds : undefined,
    claims: code === 'interaction_required' && typeof body.claims === 'string' ? body.claims : undefined
  });
}

function byStatus(status: number): AiProblem {
  switch (status) {
    case 400:
    case 413: return 'invalid_request';
    case 401: return 'sign_in';
    case 403: return 'access_refused';
    case 429: return 'busy';
    case 504: return 'time_out';
    default: return 'unavailable';
  }
}
