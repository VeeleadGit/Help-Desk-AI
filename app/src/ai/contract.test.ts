import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { AiClient } from './AiClient';
import { readAnswer } from './assistant/readAnswer';
import type { AskRequest, BackendSettingsUpdate, PrepareRequest } from './contract';
import { AiError } from './errors';

interface IFixture {
  id: string;
  method: string;
  path: string;
  request?: unknown;
  response: { status?: number; body?: unknown; networkError?: boolean };
}

const file = join(__dirname, '../../../demo/data/ai/fixtures.json');
const fixtures: IFixture[] = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as IFixture[]) : [];

/** Every sample answer of the contract, made and validated against the contract file by the demo data tests. */
(fixtures.length > 0 ? describe : describe.skip)('sample answers of the contract', () => {
  it.each(fixtures.map(fixture => [fixture.id, fixture] as const))('%s', async (_id, { path, method, request, response }) => {
    let calls = 0;
    const client = new AiClient({
      getAccessToken: () => Promise.resolve('t'),
      fetch: () => {
        calls++;
        const text = typeof response.body === 'string' ? response.body : response.body === undefined ? '' : JSON.stringify(response.body);
        return response.status === undefined ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve({ ok: response.status < 300, status: response.status, text: () => Promise.resolve(text) });
      }
    }, 'https://a.azurewebsites.net', '44444444-4444-4444-8444-444444444444');
    const run = (): Promise<unknown> => {
      switch (`${method} ${path.split('?')[0]}`) {
        case 'GET /api/health': return client.getHealth();
        case 'GET /api/connection-test': return client.testConnection();
        case 'POST /api/ask': return client.ask(request as AskRequest).then(answer => readAnswer(answer, 'https://helpdesk.example.com'));
        case 'POST /api/prepare': return client.prepare(request as PrepareRequest);
        case 'GET /api/settings': return client.getSettings();
        case 'PUT /api/settings': return client.updateSettings(request as BackendSettingsUpdate);
        default: throw new Error(`Unknown operation ${method} ${path}`);
      }
    };
    const result = await run().catch(error => error as unknown);
    expect(calls).toBe(1);
    if (response.status === 200 && typeof response.body === 'object') {
      expect(result).not.toBeInstanceOf(Error);
    } else {
      expect(result).toBeInstanceOf(AiError);
    }
  });
});
