import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { aiAdminStrings } from '../loc';
import { PRODUCT_TAG } from './admin/AzureReader';
import { INSTALL_AREAS, REGIONS } from './admin/AzureInstaller';
import { AiClient } from './AiClient';
import { readConnectionCode } from './codes';
import type { AiError } from './errors';
import { AZURE_TIMES } from './admin/AzureApi';
import { SUBSCRIPTION } from './fake/FakeAzure';
import { FakeRelease } from './fake/FakeRelease';
import { createAiWorld, PLACE } from './testing/aiWorld';

/** Compares the app with the files of the Azure part, so that a change on one side is noticed on the other. */
const root = join(__dirname, '../../../azure');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const APP = '44444444-4444-4444-8444-444444444444';
const template = (): string => read('infra/main.bicep');

(existsSync(join(root, 'infra/main.bicep')) ? describe : describe.skip)('app and Azure files', () => {
  const connection = readConnectionCode(createAiWorld().backend.connectionCode, PLACE);

  it('reads exactly the fields that the template writes', () => {
    const text = template();
    const start = text.indexOf('var connection = base64(string({');
    const block = text.slice(start, text.indexOf('}))', start));
    const fields = Array.from(block.matchAll(/^ {2}(\w+):/gm), match => match[1]);
    expect(fields.sort()).toEqual(Object.keys(connection).sort());
    expect(text).toContain("output connectionCode string = 'HDAI1.");
    ['functionAppName', 'processingArea'].forEach(name => expect(text).toContain(`output ${name} string`));
  });

  it('looks in Azure for the tag that the template sets', () => {
    expect(JSON.parse(read('infra/backend.json')).productTag).toBe(PRODUCT_TAG);
    expect(template()).toContain('var tags = { product: backend.productTag }');
  });

  it('sends only parameters that the templates have, and every one without a default', async () => {
    const parametersOf = (file: string): Record<string, { defaultValue?: unknown; type: string; allowedValues?: unknown[] }> => JSON.parse(read(`infra/generated/${file}`)).parameters;
    const world = createAiWorld({ release: await FakeRelease.create() });
    const { admin } = world.as('sue').parts.ai;
    Object.assign(AZURE_TIMES, { poll: 1, registration: 1 });
    const sentBy = async (start: () => Promise<void>): Promise<Record<string, { value: unknown }>> => {
      await start();
      const { body } = world.azure.requests.filter(({ method }) => method === 'PUT').pop() ?? {};
      return (body?.properties as { parameters: Record<string, { value: unknown }> }).parameters;
    };
    const finish = async (): Promise<void> => {
      world.azure.finish(world.azure.runs[world.azure.runs.length - 1]);
      expect(await admin.checkRun()).toBe('done');
      world.clock.addHours(1);
    };
    await admin.acceptNotice();
    const install = await sentBy(() => admin.install({
      subscriptionId: SUBSCRIPTION, resourceGroup: 'rg-helpdesk-ai', area: 'eu', region: REGIONS.eu[0].name, monthlyQuestions: 1000, alertEmail: 'sue@contoso.com', monthlyBudget: 50, isLocked: true
    }, () => undefined));
    await finish();
    const administrator = await sentBy(() => admin.changeInstallation('administrator', () => undefined));
    await finish();
    const update = await sentBy(() => admin.changeInstallation('update', () => undefined));
    for (const [sent, file] of [[install, 'azuredeploy.json'], [administrator, 'azuredeploy.json'], [update, 'azuredeploy.update.json']] as const) {
      const known = parametersOf(file);
      expect(Object.keys(sent).filter(name => !known[name])).toEqual([]);
      expect(Object.keys(known).filter(name => known[name].defaultValue === undefined && !sent[name])).toEqual([]);
      Object.entries(sent).forEach(([name, { value }]) => {
        expect([name, typeof value]).toEqual([name, { string: 'string', int: 'number', bool: 'boolean' }[known[name].type.toLowerCase()]]);
        expect(known[name].allowedValues ?? [value]).toContain(value);
      });
    }
  });

  it('offers only regions that the template knows', () => {
    const { parameters } = JSON.parse(read('infra/generated/azuredeploy.json')) as { parameters: Record<string, { allowedValues?: string[] }> };
    for (const area of INSTALL_AREAS) {
      expect(REGIONS[area].length).toBeGreaterThan(0);
      ['location', 'modelLocation'].forEach(name => expect(REGIONS[area].map(region => region.name).filter(region => parameters[name].allowedValues && !parameters[name].allowedValues?.includes(region))).toEqual([]));
    }
  });

  it('knows every refusal of the backend', async () => {
    const list = Array.from(read('backend/src/http/problem.ts').matchAll(/^ {2}([a-z_]+): \[(\d{3}),/gm), match => ({ name: match[1], status: Number(match[2]) }));
    expect(list.length).toBeGreaterThan(20);
    for (const { name, status } of list) {
      const client = new AiClient({
        getAccessToken: () => Promise.resolve('t'),
        fetch: () => Promise.resolve({ ok: false, status, text: () => Promise.resolve(JSON.stringify({ code: name })) })
      }, 'https://a.azurewebsites.net', APP);
      const error = (await client.getSettings().catch(caught => caught as AiError)) as AiError;
      expect(error.backendCode).toBe(name);
      expect((aiAdminStrings as Record<string, string>)[`p_${error.problem}`]).toBeTruthy();
      expect(status < 500 && error.problem === 'unavailable').toBe(false);
    }
  });

  it('has a text for every result of the connection test', () => {
    const types = readFileSync(join(__dirname, 'contract/api.ts'), 'utf8');
    const texts = aiAdminStrings as Record<string, string>;
    const valuesOf = (first: string): string[] => {
      const line = types.split('\n').find(item => item.includes(`: "${first}" |`)) ?? '';
      return Array.from(line.matchAll(/"([a-z_]+)"/g), match => match[1]);
    };
    const groups: [string, string, number][] = [['ok', 't_', 7], ['sign_in', 'part_', 3]];
    for (const [first, prefix, least] of groups) {
      const values = first === 'ok' ? types.split('\n').filter(item => item.includes('"deployment_not_found"')).flatMap(item => Array.from(item.matchAll(/"([a-z_]+)"/g), match => match[1])) : valuesOf(first);
      expect(values.length).toBeGreaterThanOrEqual(least);
      expect(values.filter(value => !texts[prefix + value])).toEqual([]);
    }
  });
});
