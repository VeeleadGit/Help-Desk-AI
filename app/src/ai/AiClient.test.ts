import type { IHostContext, IHostResponse } from '../shell/hostContext';
import { AiClient, TIME_LIMITS } from './AiClient';
import type { AskRequest } from './contract';
import type { AiError } from './errors';

const request: AskRequest = { question: 'VPN down', conversation_history: [], categories: [], articles: [{ title: 'VPN', url: 'https://contoso.sharepoint.com/a', passages: [{ text: 'Sign in again.' }] }] };
const ok = { status: 'answered', outcome: 'answered', answer: 'x', sources: [] };

function createClient(answer: () => Promise<{ status: number; body: string }>, token: IHostContext['getAccessToken'] = () => Promise.resolve('t')): {
  client: AiClient; calls: { url: string; init: Parameters<IHostContext['fetch']>[1] }[]; tokens: string[][];
} {
  const calls: { url: string; init: Parameters<IHostContext['fetch']>[1] }[] = [];
  const tokens: string[][] = [];
  const client = new AiClient({
    getAccessToken: (resource, claims) => {
      tokens.push([resource, claims ?? '']);
      return token(resource, claims);
    },
    fetch: async (url, init): Promise<IHostResponse> => {
      calls.push({ url, init });
      const { status, body } = await answer();
      return { status, ok: status < 300, text: () => Promise.resolve(body) };
    }
  }, 'https://a.azurewebsites.net', '44444444-4444-4444-8444-444444444444');
  return { client, calls, tokens };
}
const failure = (work: Promise<unknown>): Promise<AiError> => work.then(() => { throw new Error('No failure'); }, error => error as AiError);

describe('AiClient', () => {
  it('asks for the token of the API of the publisher', async () => {
    const { client, calls, tokens } = createClient(() => Promise.resolve({ status: 200, body: JSON.stringify(ok) }));
    await client.ask(request);
    expect(tokens).toEqual([['44444444-4444-4444-8444-444444444444', '']]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://a.azurewebsites.net/api/ask');
    expect(calls[0].init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' } });
    expect(Object.keys(calls[0].init?.headers ?? {}).map(name => name.toLowerCase())).not.toContain('x-functions-key');
  });

  it('checks the health without a token', async () => {
    const { client, calls, tokens } = createClient(() => Promise.resolve({ status: 200, body: '{"hello":1}' }));
    expect((await failure(client.getHealth())).problem).toBe('not_our_backend');
    expect(tokens).toHaveLength(0);
    expect(calls[0].init?.headers).toEqual({ Accept: 'application/json' });
  });

  it.each([
    [400, '{"code":"invalid_request"}', 'invalid_request'], [401, '', 'sign_in'], [401, '{"code":"token_invalid"}', 'access_refused'], [403, '', 'access_refused'],
    [403, '{"code":"role_missing"}', 'admin_role_missing'], [403, '{"code":"ai_off"}', 'ai_off'],
    [403, '{"code":"ai_admins_only"}', 'ai_off'], [413, '', 'invalid_request'], [429, '{"code":"user_daily_limit"}', 'user_limit'], [429, '{"code":"monthly_limit"}', 'monthly_limit'],
    [429, '{"code":"model_busy"}', 'busy'], [429, '', 'busy'], [500, '<html>Error</html>', 'unavailable'], [503, '{"code":"a_new_code"}', 'unavailable'],
    [503, '{"code":"storage_unavailable"}', 'unavailable'], [504, '{"code":"time_limit"}', 'time_out'], [200, '<html></html>', 'unavailable'], [200, '{"broken', 'unavailable'],
    [200, '[]', 'unavailable'], [200, '{"status":"error"}', 'unavailable']
  ])('%s %s is one request and gives "%s"', async (status, body, expected) => {
    const { client, calls } = createClient(() => Promise.resolve({ status, body }));
    expect((await failure(client.ask(request))).problem).toBe(expected);
    expect(calls).toHaveLength(1);
  });

  it('keeps reference, waiting time and claims', async () => {
    const limited = createClient(() => Promise.resolve({ status: 429, body: '{"code":"rate_limited","retry_after_seconds":42,"request_id":"r-1"}' }));
    expect(await failure(limited.client.testConnection())).toMatchObject({ problem: 'busy', retryAfterSeconds: 42, reference: 'r-1', backendCode: 'rate_limited' });
    const challenge = createClient(() => Promise.resolve({ status: 401, body: '{"code":"interaction_required","claims":"{\\"access_token\\":{}}"}' }));
    const { claims } = await failure(challenge.client.ask(request));
    expect(claims).toBe('{"access_token":{}}');
    await failure(challenge.client.ask(request, { claims }));
    expect(challenge.tokens[1][1]).toBe('{"access_token":{}}');
  });

  it('sends nothing without a token', async () => {
    const { client, calls } = createClient(() => Promise.resolve({ status: 200, body: '{}' }), () => Promise.reject(new Error('AADSTS65001')));
    expect((await failure(client.ask(request))).problem).toBe('token_not_approved');
    expect(calls).toHaveLength(0);
  });

  it('names a network failure', async () => {
    const { client } = createClient(() => Promise.reject(new TypeError('Failed to fetch')));
    expect((await failure(client.getHealth())).problem).toBe('unreachable');
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect((await failure(client.getHealth())).problem).toBe('offline');
    online.mockRestore();
  });

  it('stops waiting after 30 seconds and when the user cancels', async () => {
    jest.useFakeTimers();
    const { client, calls } = createClient(() => new Promise(() => undefined));
    const late = failure(client.ask(request));
    await jest.advanceTimersByTimeAsync(TIME_LIMITS.ask - 1);
    expect(calls[0].init?.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect((await late).problem).toBe('time_out');
    expect(calls[0].init?.signal?.aborted).toBe(true);
    const abort = new AbortController();
    const cancelled = failure(client.ask(request, { signal: abort.signal }));
    await jest.advanceTimersByTimeAsync(10);
    abort.abort();
    expect((await cancelled).problem).toBe('cancelled');
    expect(calls[1].init?.signal?.aborted).toBe(true);
    jest.useRealTimers();
  });
});
