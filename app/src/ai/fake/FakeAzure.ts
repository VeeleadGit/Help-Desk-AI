import type { IHostContext, IHostResponse } from '../../shell/hostContext';
import type { Row } from '../admin/AzureApi';
import { REGIONS } from '../admin/AzureInstaller';
import { PRODUCT_TAG } from '../admin/AzureReader';
import { createInstallCode, type IExpectedPlace } from '../codes';
import type { FakeBackend } from './FakeBackend';

const ARM = 'https://management.azure.com';
export const SUBSCRIPTION = '66666666-6666-4666-8666-666666666666';
const TOKEN = 'fake-azure-token';
const FUNCTION_APP = 'func-helpdesk-a1b2c3d4';

export interface IFakeRun {
  subscriptionId: string;
  resourceGroup: string;
  name: string;
  properties: Record<string, unknown>;
}

/** Azure Resource Manager in memory, as far as the app uses it. For tests and the demo only. */
export class FakeAzure {
  public readonly requests: { method: string; url: string; body?: Row }[] = [];
  /** Rejects the next token requests. */
  public readonly tokenErrors: Error[] = [];
  /** Status codes of the next answers. */
  public readonly failures: number[] = [];
  /** Errors that the next checks of a template find. */
  public readonly refusals: { code: string; message: string }[] = [];
  public subscriptions: { subscriptionId: string; displayName?: string; tenantId?: string; state: string }[];
  /** Services that this subscription does not know yet. */
  public readonly unregistered: Set<string> = new Set();
  /** Resource groups with the tags of their resources. */
  public readonly groups: Map<string, { product?: string }[]> = new Map();
  public runs: IFakeRun[] = [];
  /** The function app that exists in Azure. */
  public hostName: string | undefined;
  /** Called before each look at a run; the demo moves its installation on here. */
  public onLook: ((run: IFakeRun) => void) | undefined;

  public constructor(private readonly _backend: FakeBackend, private readonly _place: IExpectedPlace, private readonly _now: () => Date = () => new Date()) {
    this.hostName = new URL(_backend.endpoint).host;
    this.subscriptions = [{ subscriptionId: SUBSCRIPTION, displayName: 'IT Services', tenantId: _place.tenantId, state: 'Enabled' }];
  }

  /** A run of our template for this site that this app has not started, for example before "Disconnect". */
  public start(changes: Partial<IExpectedPlace> = {}, resourceGroup: string = 'rg-helpdesk-ai'): IFakeRun {
    return this._add(SUBSCRIPTION, resourceGroup, `earlier-${this.runs.length}`, { installCode: createInstallCode({ ...this._place, ...changes }, this._backend.appId), location: 'westeurope' });
  }

  public finish(run: IFakeRun, connectionCode?: string): void {
    const parameters = run.properties.parameters as Record<string, { value?: unknown }>;
    const region = String(parameters.location?.value ?? 'westeurope');
    const area = parameters.processingScope?.value === 'GlobalStandard' ? 'global' : (['eu', 'us', 'apac'] as const).find(key => REGIONS[key].some(({ name }) => name === region)) ?? 'eu';
    const outputs = parameters.installCode ? {
      connectionCode: connectionCode ?? this._backend.createConnectionCode({ resourceGroup: run.resourceGroup, region }), endpoint: this._backend.endpoint, functionAppName: FUNCTION_APP, processingArea: area
    } : { backendVersion: this._backend.health.backend_version };
    Object.assign(run.properties, {
      provisioningState: 'Succeeded', timestamp: this._now().toISOString(), outputs: Object.fromEntries(Object.entries(outputs).map(([name, value]) => [name, { type: 'String', value }]))
    });
  }

  public fail(run: IFakeRun, code: string, message: string): void {
    Object.assign(run.properties, {
      provisioningState: 'Failed', timestamp: this._now().toISOString(),
      error: { code: 'DeploymentFailed', message: 'At least one resource deployment operation failed.', details: [{ code: 'ResourceDeploymentFailure', message: 'Nested.', details: [{ code, message }] }] }
    });
  }

  /** Stands in front of the backend: it takes the calls to Azure and passes on the others. */
  public connect(next: Pick<IHostContext, 'fetch' | 'getAccessToken'>): Pick<IHostContext, 'fetch' | 'getAccessToken'> {
    return {
      getAccessToken: async (resource, claims) => {
        if (resource !== ARM) {
          return next.getAccessToken(resource, claims);
        }
        const error = this.tokenErrors.shift();
        if (error) {
          throw error;
        }
        return TOKEN;
      },
      fetch: (url, init) => {
        if (new URL(url).origin !== ARM) {
          return next.fetch(url, init);
        }
        const method = init?.method ?? 'GET';
        const body = init?.body === undefined ? undefined : JSON.parse(init.body) as Row;
        this.requests.push({ method, url, body });
        return Promise.resolve(init?.headers?.Authorization === `Bearer ${TOKEN}` ? this._answer(method, new URL(url), body) : respond(401, {}));
      }
    };
  }

  private _add(subscriptionId: string, resourceGroup: string, name: string, parameters: Record<string, unknown>): IFakeRun {
    const run: IFakeRun = {
      subscriptionId, resourceGroup, name,
      properties: {
        provisioningState: 'Running', timestamp: this._now().toISOString(), correlationId: '77777777-7777-4777-8777-777777777777',
        parameters: Object.fromEntries(Object.entries(parameters).map(([key, value]) => [key, { value }]))
      }
    };
    this.runs.push(run);
    this.groups.set(keyOf(subscriptionId, resourceGroup), [{ product: PRODUCT_TAG }]);
    return run;
  }

  private _answer(method: string, { pathname, searchParams }: URL, body: Row = {}): IHostResponse {
    const failure = this.failures.shift();
    if (failure) {
      return respond(failure, { error: { code: 'Sample', message: 'Sample' } });
    }
    const path = decodeURIComponent(pathname);
    if (path === '/subscriptions') {
      return respond(200, { value: this.subscriptions });
    }
    const [, subscriptionId = '', rest = ''] = /^\/subscriptions\/([^/]+)\/(.+)$/.exec(path) ?? [];
    if (rest === 'resources') {
      const isOurs = searchParams.get('$filter') === `tagName eq 'product' and tagValue eq '${PRODUCT_TAG}'`;
      const names = Array.from(new Set(this.runs.filter(run => run.subscriptionId === subscriptionId).map(run => run.resourceGroup)));
      return respond(200, { value: isOurs ? names.map(name => ({ id: `/subscriptions/${subscriptionId}/resourceGroups/${name}/providers/Microsoft.Storage/storageAccounts/st` })) : [] });
    }
    const [, provider, action] = /^providers\/([^/]+)(\/register)?$/.exec(rest) ?? [];
    if (provider) {
      if (method === 'POST' && action) {
        this.unregistered.delete(provider);
      }
      return respond(200, { registrationState: this.unregistered.has(provider) ? 'NotRegistered' : 'Registered' });
    }
    const [, group = '', inside = ''] = /^resourceGroups\/([^/]+)\/?(.*)$/.exec(rest) ?? [];
    return this._answerInGroup(method, subscriptionId, group, inside, body);
  }

  private _answerInGroup(method: string, subscriptionId: string, group: string, inside: string, body: Row): IHostResponse {
    const key = keyOf(subscriptionId, group);
    const resources = this.groups.get(key);
    if (!inside) {
      if (method === 'PUT') {
        this.groups.set(key, resources ?? []);
        return respond(201, { name: group });
      }
      return resources ? respond(200, { name: group }) : respond(404, {});
    }
    if (inside === 'resources') {
      return respond(200, { value: (resources ?? []).map(tags => ({ id: `${key}/x`, tags })) });
    }
    const runs = this.runs.filter(run => run.subscriptionId === subscriptionId && run.resourceGroup === group);
    const DEPLOYMENTS = 'providers/Microsoft.Resources/deployments';
    if (inside === DEPLOYMENTS) {
      runs.forEach(run => this.onLook?.(run));
      // The modules of the template are runs of their own, without an install code.
      const modules = [{ name: 'identity', properties: { provisioningState: 'Succeeded', timestamp: '2099-01-01T00:00:00Z', parameters: {} } }];
      return respond(200, { value: [...modules, ...runs.map(({ name, properties }) => ({ name, properties }))] });
    }
    if (inside.indexOf(`${DEPLOYMENTS}/`) === 0) {
      const [name, action] = inside.slice(DEPLOYMENTS.length + 1).split('/');
      if (action === 'validate') {
        const error = this.refusals.shift();
        return error ? respond(400, { error: { code: 'InvalidTemplateDeployment', message: 'The template deployment is not valid.', details: [error] } }) : respond(200, { properties: { provisioningState: 'Succeeded' } });
      }
      if (method === 'PUT') {
        const { parameters } = body.properties as { parameters: Record<string, { value: unknown }> };
        this._add(subscriptionId, group, name, Object.fromEntries(Object.entries(parameters).map(([key2, { value }]) => [key2, value])));
        return respond(201, { name, properties: { provisioningState: 'Accepted' } });
      }
      const run = runs.find(item => item.name === name);
      if (run) {
        this.onLook?.(run);
      }
      return run ? respond(200, { name, properties: run.properties }) : respond(404, {});
    }
    return inside === `providers/Microsoft.Web/sites/${FUNCTION_APP}` && this.hostName ? respond(200, { properties: { defaultHostName: this.hostName } }) : respond(404, {});
  }
}

const keyOf = (subscriptionId: string, group: string): string => `${subscriptionId}/${group}`.toLowerCase();

function respond(status: number, body: object): IHostResponse {
  return { ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) };
}
