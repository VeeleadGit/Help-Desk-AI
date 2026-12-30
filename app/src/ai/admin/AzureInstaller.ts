import type { ProcessingArea } from '../AiConnection';
import type { ICallOptions } from '../AiClient';
import { GUID, RESOURCE_GROUP } from '../codes';
import { AiError } from '../errors';
import { AZURE_TIMES, type AzureApi, type AzureSession, deploymentPath, failureOf, groupPath, objectOf, pause, type Row, same, textOf } from './AzureApi';
import { PRODUCT_TAG } from './AzureReader';
import regions from './regions.json';

export type InstallArea = Exclude<ProcessingArea, 'unknown'>;
export const INSTALL_AREAS: readonly InstallArea[] = ['eu', 'us', 'apac', 'global'];
/** Regions that offer both the model and the function app, by processing area. From azure/infra/regions.json. */
export const REGIONS: Record<InstallArea, { name: string; label: string }[]> = regions;

export interface IAzureSubscription {
  id: string;
  name: string;
}

/** What the person chooses in the setup window. */
export interface IInstallChoices {
  subscriptionId: string;
  resourceGroup: string;
  area: InstallArea;
  region: string;
  /** Upper limit for the questions of all people in one month. */
  monthlyQuestions: number;
  /** Empty: no alerts and no budget. */
  alertEmail: string;
  /** Billing currency of the subscription. 0: no budget. */
  monthlyBudget: number;
  /** Protects the resource group from being deleted by mistake. */
  isLocked: boolean;
}

/** One started run of a template. */
export interface IInstallTarget {
  subscriptionId: string;
  resourceGroup: string;
  deployment: string;
}

export interface ITemplate {
  /** Compiled Bicep, already compared with the signed release list. */
  content: Row;
  parameters: Record<string, string | number | boolean>;
}

/** What the app does between the click and the moment when Azure works alone. */
export type InstallStage = 'files' | 'providers' | 'group' | 'check' | 'start';
export type OnStage = (stage: InstallStage) => void;

const API = '2021-04-01';
/** Every resource provider of the template. */
const PROVIDERS = ['Microsoft.Web', 'Microsoft.CognitiveServices', 'Microsoft.Storage', 'Microsoft.OperationalInsights', 'Microsoft.Insights', 'Microsoft.ManagedIdentity', 'Microsoft.Consumption'];
const REGISTRATION_TRIES = 60;
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}$/;

/** Starts the Bicep template in the customer's subscription, as the signed-in person. Azure refuses what this person may not do. */
export class AzureInstaller {
  public constructor(private readonly _api: AzureApi) {}

  /** The active subscriptions of this organization that the person can see. */
  public async listSubscriptions(tenantId: string, options: ICallOptions = {}): Promise<IAzureSubscription[]> {
    const rows = await (await this._api.open(options)).getAll('/subscriptions?api-version=2022-12-01');
    const found = rows
      .filter(row => row.state === 'Enabled' && GUID.test(textOf(row.subscriptionId)) && (!textOf(row.tenantId) || same(textOf(row.tenantId), tenantId)))
      .map(row => ({ id: textOf(row.subscriptionId), name: textOf(row.displayName) || textOf(row.subscriptionId) }));
    if (found.length === 0) {
      throw new AiError('azure_no_access');
    }
    return found.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Prepares the subscription and the resource group, lets Azure check the template, and starts it. Returns at once; the work takes some minutes. */
  public async start(target: IInstallTarget, region: string | undefined, template: ITemplate, onStage: OnStage, options: ICallOptions = {}): Promise<void> {
    const azure = await this._api.open(options);
    if (region) {
      onStage('providers');
      await this._registerProviders(azure, target.subscriptionId);
      onStage('group');
      await this._prepareGroup(azure, target, region);
    }
    const path = deploymentPath(target);
    const body = { properties: { mode: 'Incremental', template: template.content, parameters: Object.fromEntries(Object.entries(template.parameters).map(([name, value]) => [name, { value }])) } };
    onStage('check');
    const check = await azure.send('POST', `${path}/validate?api-version=${API}`, body);
    if (check.error) {
      const { code, message } = failureOf(check);
      throw new AiError('azure_refused', { backendCode: code, detail: message });
    }
    onStage('start');
    try {
      await azure.send('PUT', `${path}?api-version=${API}`, body);
    } catch (error) {
      // The answer to the first try was lost, but the run has started.
      if (!(error instanceof AiError && error.backendCode === 'DeploymentActive')) {
        throw error;
      }
    }
  }

  /** A new subscription does not know the services yet. Registering costs nothing. */
  private async _registerProviders(azure: AzureSession, subscriptionId: string): Promise<void> {
    const base = `/subscriptions/${encodeURIComponent(subscriptionId)}/providers`;
    const isReady = async (name: string): Promise<boolean> => (await azure.get(`${base}/${name}?api-version=${API}`))?.registrationState === 'Registered';
    const states = await Promise.all(PROVIDERS.map(isReady));
    let waiting = PROVIDERS.filter((_name, index) => !states[index]);
    await Promise.all(waiting.map(name => azure.send('POST', `${base}/${name}/register?api-version=${API}`)));
    for (let i = 0; waiting.length > 0; i++) {
      if (i >= REGISTRATION_TRIES) {
        throw new AiError('azure_provider', { backendCode: waiting[0] });
      }
      await pause(AZURE_TIMES.registration, azure.signal);
      const ready = await Promise.all(waiting.map(isReady));
      waiting = waiting.filter((_name, index) => !ready[index]);
    }
  }

  /** Creates the group, or uses one that is empty or already ours. The resources of others are never touched. */
  private async _prepareGroup(azure: AzureSession, { subscriptionId, resourceGroup }: IInstallTarget, location: string): Promise<void> {
    const path = groupPath(subscriptionId, resourceGroup);
    if (!(await azure.get(`${path}?api-version=${API}`))) {
      await azure.send('PUT', `${path}?api-version=${API}`, { location, tags: { product: PRODUCT_TAG } });
      return;
    }
    const resources = await azure.getAll(`${path}/resources?api-version=${API}`);
    // Azure adds alert rules of its own, without our tag, to a group that is ours.
    if (resources.length > 0 && !resources.some(row => objectOf(row.tags).product === PRODUCT_TAG)) {
      throw new AiError('azure_group_used', { detail: resourceGroup });
    }
  }
}

/** The first value that Azure or the template would refuse, or undefined. */
export function findWrongChoice(choices: Partial<IInstallChoices>): keyof IInstallChoices | undefined {
  const { subscriptionId = '', resourceGroup = '', area, region, monthlyQuestions = -1, alertEmail = '', monthlyBudget = -1 } = choices;
  const isWhole = (value: number, max: number): boolean => Number.isInteger(value) && value >= 0 && value <= max;
  if (!GUID.test(subscriptionId)) {
    return 'subscriptionId';
  }
  if (!RESOURCE_GROUP.test(resourceGroup)) {
    return 'resourceGroup';
  }
  if (!area || INSTALL_AREAS.indexOf(area) < 0) {
    return 'area';
  }
  if (!REGIONS[area].some(({ name }) => name === region)) {
    return 'region';
  }
  if (!isWhole(monthlyQuestions, 1000000)) {
    return 'monthlyQuestions';
  }
  if (!isWhole(monthlyBudget, 9999999)) {
    return 'monthlyBudget';
  }
  // A budget sends an e-mail, so it needs an address.
  return (alertEmail || monthlyBudget > 0) && !EMAIL.test(alertEmail) ? 'alertEmail' : undefined;
}
