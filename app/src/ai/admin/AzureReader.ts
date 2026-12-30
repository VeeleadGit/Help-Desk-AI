import type { ICallOptions } from '../AiClient';
import { PROCESSING_AREAS, type ProcessingArea } from '../AiConnection';
import { hostOf, type IExpectedPlace, readConnectionCode, readInstallCode } from '../codes';
import { AiError } from '../errors';
import { type AzureApi, type AzureSession, deploymentPath, failureOf, groupPath, objectOf, type Row, same, textOf } from './AzureApi';
import type { IInstallTarget } from './AzureInstaller';

/** Every resource of the template carries this tag: `productTag` in azure/infra/backend.json. */
export const PRODUCT_TAG = 'helpdesk-ai-backend';
const SUBSCRIPTIONS_AT_ONCE = 5;

/** One run of our template for this helpdesk site. */
export type Installation =
  | { state: 'running' }
  | { state: 'failed'; code: string; message: string; reference: string }
  /** `connectionCode` is missing after a run that replaced only the program code. */
  | { state: 'succeeded'; connectionCode?: string; processingArea?: ProcessingArea };

interface IGroup { subscriptionId: string; name: string }

/**
 * Reads the result of our Bicep template from Azure, with GET requests only. Everything that Azure returns is checked before it is
 * used: it must belong to this site, and its address must be that of a function app that really exists in the same group.
 */
export class AzureReader {
  public constructor(private readonly _api: AzureApi) {}

  /** The run that the app has started, or undefined when Azure does not know it any more. */
  public async read(target: IInstallTarget, place: IExpectedPlace, isCodeOnly: boolean, options: ICallOptions = {}): Promise<Installation | undefined> {
    const azure = await this._api.open(options);
    const row = await azure.get(`${deploymentPath(target)}?api-version=2021-04-01`);
    const properties = objectOf(row?.properties);
    if (!row) {
      return undefined;
    }
    if (isCodeOnly) {
      return properties.provisioningState === 'Succeeded' ? { state: 'succeeded' } : this._describe(azure, { subscriptionId: target.subscriptionId, name: target.resourceGroup }, properties, place);
    }
    if (!belongsTo(properties, place)) {
      throw new AiError('azure_result');
    }
    return this._describe(azure, { subscriptionId: target.subscriptionId, name: target.resourceGroup }, properties, place);
  }

  /** The newest run for this site in all subscriptions that the person can see, or undefined. */
  public async find(place: IExpectedPlace, options: ICallOptions = {}): Promise<Installation | undefined> {
    const azure = await this._api.open(options);
    const subscriptions = (await azure.getAll('/subscriptions?api-version=2022-12-01')).filter(row => row.state === 'Enabled').map(row => textOf(row.subscriptionId));
    if (subscriptions.length === 0) {
      throw new AiError('azure_no_access');
    }
    const runs: { group: IGroup; properties: Row; time: number }[] = [];
    for (const group of await this._findGroups(azure, subscriptions)) {
      const rows = await azure.getAll(`${groupPath(group.subscriptionId, group.name)}/providers/Microsoft.Resources/deployments?api-version=2021-04-01`);
      rows.map(row => objectOf(row.properties)).filter(properties => belongsTo(properties, place)).forEach(properties => {
        runs.push({ group, properties, time: Date.parse(textOf(properties.timestamp)) || 0 });
      });
    }
    const newest = runs.sort((a, b) => b.time - a.time)[0];
    return newest && this._describe(azure, newest.group, newest.properties, place);
  }

  private async _describe(azure: AzureSession, group: IGroup, properties: Row, place: IExpectedPlace): Promise<Installation | undefined> {
    switch (properties.provisioningState) {
      case 'Succeeded': return this._readResult(azure, group, properties, place);
      case 'Failed':
      case 'Canceled': {
        const { code, message } = failureOf(properties);
        return { state: 'failed', code: code || String(properties.provisioningState), message, reference: textOf(properties.correlationId) };
      }
      default: return { state: 'running' };
    }
  }

  /** The groups that hold a resource with our tag. A subscription that refuses is skipped, unless all of them do. */
  private async _findGroups(azure: AzureSession, subscriptions: string[]): Promise<IGroup[]> {
    const filter = encodeURIComponent(`tagName eq 'product' and tagValue eq '${PRODUCT_TAG}'`);
    const groups = new Map<string, IGroup>();
    let refusal: unknown;
    let answers = 0;
    for (let i = 0; i < subscriptions.length; i += SUBSCRIPTIONS_AT_ONCE) {
      await Promise.all(subscriptions.slice(i, i + SUBSCRIPTIONS_AT_ONCE).map(async subscriptionId => {
        try {
          const rows = await azure.getAll(`/subscriptions/${encodeURIComponent(subscriptionId)}/resources?$filter=${filter}&api-version=2021-04-01`);
          answers++;
          rows.forEach(row => {
            const name = /\/resourceGroups\/([^/]+)\//i.exec(textOf(row.id))?.[1];
            if (name) {
              groups.set(`${subscriptionId}/${name}`.toLowerCase(), { subscriptionId, name });
            }
          });
        } catch (error) {
          if (!(error instanceof AiError && error.problem === 'azure_no_access')) {
            throw error;
          }
          refusal = error;
        }
      }));
    }
    if (answers === 0 && refusal) {
      throw refusal;
    }
    return Array.from(groups.values());
  }

  private async _readResult(azure: AzureSession, group: IGroup, properties: Row, place: IExpectedPlace): Promise<Installation | undefined> {
    const outputs = objectOf(properties.outputs);
    const output = (name: string): string => textOf(objectOf(outputs[name]).value);
    const connectionCode = output('connectionCode');
    const code = readConnectionCode(connectionCode, place);
    const appName = output('functionAppName');
    if (!same(code.subscriptionId, group.subscriptionId) || !same(code.resourceGroup, group.name) || !/^[a-z0-9-]{2,60}$/i.test(appName)) {
      throw new AiError('azure_result');
    }
    const site = await azure.get(`${groupPath(group.subscriptionId, group.name)}/providers/Microsoft.Web/sites/${appName}?api-version=2023-12-01`);
    if (!site) {
      // The history outlives a deleted function app.
      return undefined;
    }
    const host = textOf(objectOf(site.properties).defaultHostName);
    if (!host || !same(host, hostOf(code.endpoint) ?? '')) {
      throw new AiError('azure_result');
    }
    return { state: 'succeeded', connectionCode, processingArea: PROCESSING_AREAS.find(area => area !== 'unknown' && area === output('processingArea')) };
  }
}

/** A run of our template for this site: its install code, a normal parameter of the template, names the site. */
function belongsTo(properties: Row, place: IExpectedPlace): boolean {
  const code = textOf(objectOf(objectOf(properties.parameters).installCode).value);
  try {
    readInstallCode(code, place);
    return true;
  } catch {
    return false;
  }
}
