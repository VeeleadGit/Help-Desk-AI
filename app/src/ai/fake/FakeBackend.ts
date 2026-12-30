import type { IHostContext, IHostRequest, IHostResponse } from '../../shell/hostContext';
import { buildApiResource, encodeCode, type IConnectionCode, type IExpectedPlace } from '../codes';
import type {
  AskRequest, AskResponse, BackendSettings, BackendSettingsUpdate, ConnectionTest, Health, PrepareRequest, PrepareResponse, TestPart, TestPartName
} from '../contract';

/**
 * A backend in memory that follows the API contract: order of checks, codes and limits. For tests and the demo only; no
 * file of the product imports it. It has no model: an "answer" is the beginning of the first two articles that the app sends.
 */
export interface IFakeBackendOptions {
  place: IExpectedPlace;
  getUser: () => { id: string; isAdmin: boolean };
  now?: () => Date;
  /** Milliseconds of each call, so that waiting can be seen in the demo. */
  latency?: number;
}

export interface IFakeProblem {
  status: number;
  /** An object is sent as JSON, a text as it is. */
  body?: object | string;
}

const APP_ID = '44444444-4444-4444-8444-444444444444';
const HOST = 'func-helpdesk-a1b2c3d4.westeurope-01.azurewebsites.net';
const TOKEN = 'fake-token';

export class FakeBackend {
  public readonly endpoint: string = `https://${HOST}`;
  public readonly appId: string = APP_ID;
  public settings: BackendSettings = {
    state: 'off', monthly_questions_used: 0, monthly_question_limit: 1000, monthly_question_ceiling: 2000, daily_questions_per_user: 30, period_ends_at: ''
  };
  public health: Health = { status: 'ok', backend_version: '2.0.0', contract_version: '2.0', min_client_version: '2.0.0' };
  /** Codes that replace the result of a part in the connection test. */
  public readonly faults: Partial<Record<TestPartName, Pick<TestPart, 'result' | 'code' | 'fix_owner'>>> = {};
  /** Every request that arrived, for "exactly one request". */
  public readonly requests: { method: string; path: string; headers: Record<string, string>; body?: unknown }[] = [];
  public readonly tokenRequests: { resource: string; claims?: string }[] = [];
  /** Rejects the next token requests, for example with `new Error('AADSTS65001: ...')`. */
  public readonly tokenErrors: Error[] = [];
  private readonly _problems: IFakeProblem[] = [];
  private _isStuck: boolean = false;
  private readonly _asked: Map<string, number> = new Map();
  /** Request IDs that are counted already. */
  private readonly _counted: Set<string> = new Set();
  private _nextId: number = 1;

  public constructor(private readonly _options: IFakeBackendOptions) {}

  /** The next calls get these answers, in this order. */
  public failNext(...problems: IFakeProblem[]): void {
    this._problems.push(...problems);
  }

  /** The next call never answers. */
  public hangNext(): void {
    this._isStuck = true;
  }

  public get connectionCode(): string {
    return this.createConnectionCode();
  }

  public createConnectionCode(changes: Partial<IConnectionCode> = {}): string {
    const { tenantId, siteId, libraryId } = this._options.place;
    return encodeCode('HDAI1', {
      v: 1, endpoint: this.endpoint, tenantId, appId: APP_ID, siteId, libraryId, identityId: '55555555-5555-4555-8555-555555555555',
      subscriptionId: '66666666-6666-4666-8666-666666666666', resourceGroup: 'rg-helpdesk-ai', region: 'westeurope', backend: '2.0.0', contract: '2.0', ...changes
    });
  }

  /** The two functions of the host that the AI area uses. Other addresses go to `next`. */
  public connect(next: IHostContext['fetch']): Pick<IHostContext, 'fetch' | 'getAccessToken'> {
    return {
      getAccessToken: async (resource, claims) => {
        this.tokenRequests.push({ resource, claims });
        const error = this.tokenErrors.shift();
        if (error) {
          throw error;
        }
        if (resource !== buildApiResource(APP_ID)) {
          throw new Error('AADSTS500011: The resource principal was not found in the tenant.');
        }
        return TOKEN;
      },
      fetch: (url, init) => (new URL(url).host === HOST ? this._handle(url, init ?? {}) : next(url, init))
    };
  }

  private async _handle(url: string, init: IHostRequest): Promise<IHostResponse> {
    const { pathname } = new URL(url);
    const method = init.method ?? 'GET';
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as unknown);
    this.requests.push({ method, path: pathname, headers: init.headers ?? {}, body });
    if (this._isStuck) {
      this._isStuck = false;
      return new Promise(() => undefined);
    }
    await new Promise(resolve => setTimeout(resolve, this._options.latency ?? 0));
    if (init.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const planned = this._problems.shift();
    if (planned) {
      return respond(planned.status, planned.body ?? '');
    }
    const operation = `${method} ${pathname}`;
    if (operation === 'GET /api/health') {
      return respond(200, this.health);
    }
    if (init.headers?.Authorization !== `Bearer ${TOKEN}`) {
      return this._problem(401, 'token_missing');
    }
    const { isAdmin } = this._options.getUser();
    switch (operation) {
      case 'GET /api/connection-test': return respond(200, this._test(isAdmin));
      case 'POST /api/prepare': return this._prepare(body as PrepareRequest);
      case 'POST /api/ask': return this._ask(body as AskRequest);
      case 'GET /api/settings': return isAdmin ? respond(200, this._describe()) : this._problem(403, 'role_missing');
      case 'PUT /api/settings': return isAdmin ? this._update(body as BackendSettingsUpdate) : this._problem(403, 'role_missing');
      default: return respond(404, '');
    }
  }

  private _test(isAdmin: boolean): ConnectionTest {
    const names: TestPartName[] = ['sign_in', 'chat_model', 'storage'];
    const parts = names.map<TestPart>(part => {
      const fault = this.faults[part];
      if (fault) {
        return { part, required: true, ...fault, detail: isAdmin ? `Detail for ${fault.code}` : undefined };
      }
      if (!isAdmin && this.settings.state === 'off' && part === 'chat_model') {
        return { part, required: true, result: 'skipped', code: 'not_tested' };
      }
      return { part, required: true, result: 'ok', code: 'ok', duration_ms: 12 };
    });
    return {
      overall: parts.some(part => part.result === 'failed') ? 'failed' : parts.some(part => part.result !== 'ok') ? 'warning' : 'ok',
      request_id: this._id(), backend_version: this.health.backend_version, contract_version: this.health.contract_version, tested_at: this._now().toISOString(),
      caller_is_admin: isAdmin, chat_model_version: 'sample-model', model_retirement_date: null, parts
    };
  }

  /** Both calls of one question have the same ID and count once. */
  private _count(requestId: string | undefined): IHostResponse | number {
    const { id, isAdmin } = this._options.getUser();
    if (this.settings.state === 'off') {
      return this._problem(403, 'ai_off');
    }
    if (this.settings.state === 'admins' && !isAdmin) {
      return this._problem(403, 'ai_admins_only');
    }
    const asked = this._asked.get(id) ?? 0;
    if (requestId && this._counted.has(requestId)) {
      return this.settings.daily_questions_per_user - asked;
    }
    if (asked >= this.settings.daily_questions_per_user) {
      return this._problem(429, 'user_daily_limit', { retry_after_seconds: 3600 });
    }
    if (this.settings.monthly_questions_used >= this.settings.monthly_question_limit) {
      return this._problem(429, 'monthly_limit', { retry_after_seconds: 86400 });
    }
    this._asked.set(id, asked + 1);
    this._counted.add(requestId ?? this._id());
    this.settings.monthly_questions_used++;
    return this.settings.daily_questions_per_user - asked - 1;
  }

  private _prepare({ question, attachments, client_request_id: requestId }: PrepareRequest): IHostResponse {
    const left = this._count(requestId);
    if (typeof left !== 'number') {
      return left;
    }
    const files = attachments?.length ? readFiles(attachments) : undefined;
    const words = `${question} ${files?.words ?? ''}`.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(word => word.length > 2 && COMMON.indexOf(word) < 0);
    const answer: PrepareResponse = {
      outcome: 'ready', search_words: Array.from(new Set(words)).slice(0, 12), request_id: this._id(), contract_version: '2.0', usage: { remaining_today: left },
      ...(files ? { attachment_summary: files.summary } : {})
    };
    return respond(200, answer);
  }

  private _ask({ question, articles, categories, client_request_id: requestId }: AskRequest): IHostResponse {
    const left = this._count(requestId);
    if (typeof left !== 'number') {
      return left;
    }
    const found = articles.slice(0, 2).map(({ title, url, last_modified, passages }) => {
      const text = passages.map(passage => passage.text).join(' ').replace(/\s+/g, ' ').trim();
      return { title, url, last_modified, text: text.length > 420 ? `${text.slice(0, 420)}\u2026` : text };
    });
    const all = found.map(({ title, text }) => `${title} ${text}`).join(' ').toLowerCase();
    const category = categories.find(({ name }) => all.indexOf(name.toLowerCase()) >= 0) ?? categories.find(({ subcategories }) => subcategories.some(name => all.indexOf(name.toLowerCase()) >= 0));
    const answer: AskResponse = {
      status: 'answered', outcome: 'answered', answer: found.map(({ text }, i) => `${text} [${i + 1}]`).join('\n\n'),
      sources: found.map(({ title, url, last_modified }, i) => ({ ref: i + 1, title, url, source_type: 'knowledge_base', last_modified })),
      follow_up_questions: [`Who can help me if "${found[0].title}" does not solve it?`],
      subject: question.slice(0, 200), description: question, category: category?.name ?? '',
      subcategory: category?.subcategories.find(name => all.indexOf(name.toLowerCase()) >= 0) ?? '', suggested_priority: 'Medium', show_resolution_buttons: true,
      request_id: this._id(), contract_version: '2.0', usage: { remaining_today: left }
    };
    return respond(200, answer);
  }

  private _update(change: BackendSettingsUpdate): IHostResponse {
    if ((change.monthly_question_limit ?? 0) > this.settings.monthly_question_ceiling) {
      return this._problem(400, 'limit_above_ceiling');
    }
    this.settings = { ...this.settings, ...change };
    return respond(200, this._describe());
  }

  private _describe(): BackendSettings {
    const now = this._now();
    return { ...this.settings, period_ends_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString() };
  }

  private _problem(status: number, code: string, more: object = {}): IHostResponse {
    return respond(status, { type: 'about:blank', title: code, status, code, request_id: this._id(), ...more });
  }

  private _id(): string {
    return `00000000-0000-4000-8000-${String(this._nextId++).padStart(12, '0')}`;
  }

  private _now(): Date {
    return this._options.now ? this._options.now() : new Date();
  }
}

const COMMON = ['the', 'and', 'for', 'not', 'does', 'how', 'can', 'what', 'why', 'when', 'after', 'with', 'who', 'help', 'you', 'solve', 'work'];

function respond(status: number, body: object | string): IHostResponse {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: () => Promise.resolve(text) };
}

/** Texts are really read. For pictures and Word documents the demo has no model, and says so. */
function readFiles(files: NonNullable<PrepareRequest['attachments']>): { summary: string; words: string } {
  const read = files.map(({ name, media_type: type, data }) => {
    if (type !== 'text/plain') {
      return {
        summary: `${name}: sample data. The demo does not evaluate this file; with Azure connected, the assistant describes here what it shows.`,
        words: name.replace(/\.[^.]*$/, '').replace(/[_.-]+/g, ' ')
      };
    }
    const lines = new TextDecoder().decode(Uint8Array.from(atob(data), letter => letter.charCodeAt(0))).split('\n').map(line => line.trim()).filter(line => !!line);
    const line = (lines.filter(text => /error|fail|denied|timeout/i.test(text)).pop() ?? lines[0] ?? '').slice(0, 300);
    return { summary: `${name}: "${line}"`, words: line };
  });
  return { summary: read.map(item => item.summary).join('\n'), words: read.map(item => item.words).join(' ') };
}
