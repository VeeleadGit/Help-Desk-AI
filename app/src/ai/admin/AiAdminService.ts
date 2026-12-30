import type { IDataContext } from '../../data/contracts';
import { AppError, type AppSettingValues, endpointValues, type IAiPause, type IsoDate } from '../../domain';
import { product } from '../../product';
import type { IServices } from '../../services/contracts';
import type { IHostContext } from '../../shell/hostContext';
import { type AiClient, type ICallOptions, requestToken } from '../AiClient';
import type { AiConnection, IConnectionInfo, IStoredConnection, IStoredState, ProcessingArea } from '../AiConnection';
import { buildApiResource, createInstallCode, type IExpectedPlace, readConnectionCode } from '../codes';
import type { BackendSettings, BackendSettingsUpdate, ConnectionTest } from '../contract';
import { AiError, type AiProblem } from '../errors';
import { checkHealth, compareVersions } from '../versions';
import { AZURE_TIMES, type AzureApi, pause } from './AzureApi';
import {
  type AzureInstaller, findWrongChoice, type IAzureSubscription, type IInstallChoices, type IInstallTarget, type InstallArea, type ITemplate, type OnStage
} from './AzureInstaller';
import type { AzureReader, Installation } from './AzureReader';
import type { ICheckedRelease, IReleaseList, ReleasePurpose, ReleaseService } from './release';

/** What the app sees in Azure. `none`: no run. `starting`: the resources exist, the backend does not answer yet. */
export type InstallProgress = 'none' | 'running' | 'starting' | 'done';

interface IDone {
  by: string;
  at: IsoDate;
}

/** Row `consent`: who accepted the cost and data notice. A new text gets a new version and must be accepted again. */
export interface IStoredConsent extends IDone {
  version: number;
}
export const NOTICE_VERSION = 2;
/** Below this number the assistant will rarely find an answer. A warning only. */
export const FEW_ARTICLES = 10;

/**
 * `install`: everything. `administrator`: the same template again; it keeps region, model and limits and adds the person who runs it to the
 * AI administrators. `update` and `previous`: another version of the program code.
 */
export type RunKind = 'install' | 'administrator' | 'update' | 'previous';

/** A run that the app has started in Azure. It is stored, so the app finds it again after the window was closed. */
export interface IStoredRun extends IDone, IInstallTarget {
  kind: RunKind;
  version: string;
}

/** Row `setup`: how far the journey is, for several people over several days. Holds IDs, names and times only. */
export interface IStoredSetup {
  /** Both API requests gave a token. */
  approved?: IDone;
  run?: IStoredRun;
  /** Newest release list seen, so that an old one cannot hide a security notice. */
  releaseSequence?: number;
  releaseIssuedAt?: IsoDate;
  /** Newest version of the SharePoint app in that list. */
  releaseAppVersion?: string;
  /** Last time the list was read and its signature was right. */
  releaseCheckedAt?: IsoDate;
  /** A site owner allowed the browser to read the list once a week. Off until somebody switches it on. */
  releaseAutoCheck?: boolean;
  /** Last automatic try, also a failed one, so that a download server that is down is not asked at every page. */
  releaseTriedAt?: IsoDate;
}

export interface IAppUpdate {
  installed: string;
  available: string;
}
const AUTO_CHECK_DAYS = 7;
/** A new function app needs some minutes before it answers. */
const STARTING: readonly AiProblem[] = ['unreachable', 'unavailable', 'time_out', 'not_our_backend'];

/** Row `lastTest`. Codes only; the detail text of the backend is shown once and not stored. */
export interface IStoredTest extends IDone {
  overall: ConnectionTest['overall'];
  /** The test is valid for this address only. */
  endpoint: string;
  callerIsAdmin: boolean;
  backendVersion: string;
  chatModelVersion?: string;
  modelRetirementDate?: string;
  parts: Pick<ConnectionTest['parts'][number], 'part' | 'result' | 'code' | 'fix_owner'>[];
}

export interface IAiOverview {
  place: IExpectedPlace;
  info: IConnectionInfo;
  consent?: IStoredConsent;
  setup: IStoredSetup;
  lastTest?: IStoredTest;
  pause: IAiPause;
  publishedArticles: number;
  /** False: this package names no app registration of the publisher, so AI cannot be set up. */
  hasApiApp: boolean;
  /** The person who has the page open. */
  user: { name: string; email: string };
  /** The last list that was read names a newer version of this app. */
  appUpdate?: IAppUpdate;
}

/** What is still missing for each of the two API requests. */
export interface IApprovals {
  api?: AiError;
  azure?: AiError;
}

export interface IAdminDependencies {
  host: IHostContext;
  data: Pick<IDataContext, 'aiConnection' | 'appSettings'>;
  connection: AiConnection;
  release: ReleaseService;
  azure: AzureApi;
  reader: Pick<AzureReader, 'find' | 'read'>;
  installer: Pick<AzureInstaller, 'listSubscriptions' | 'start'>;
  getServices: () => IServices;
  now?: () => Date;
}

/**
 * Business functions of the Azure AI section, for site owners only (FR-04). SharePoint refuses the writing to anybody else;
 * the check here also stops the calls to the backend and to the release server.
 */
export class AiAdminService {
  public constructor(private readonly _deps: IAdminDependencies) {}

  public async getOverview(): Promise<IAiOverview> {
    await this._demandOwner();
    const { connection, data, getServices } = this._deps;
    const services = getServices();
    connection.forget();
    const [place, info, consent, setup, lastTest, pause, publishedArticles, user] = await Promise.all([
      connection.getPlace(), connection.getInfo(), data.aiConnection.read<IStoredConsent>('consent'), this._readSetup(),
      data.aiConnection.read<IStoredTest>('lastTest'), services.configuration.get('ai_pause'),
      services.knowledge.count({ statuses: ['Published'] }), services.users.getCurrentUser()
    ]);
    return {
      place, info, setup, pause, publishedArticles, appUpdate: this._findAppUpdate(setup),
      consent: consent?.version === NOTICE_VERSION ? consent : undefined,
      lastTest: lastTest && lastTest.endpoint === info.connection?.code?.endpoint ? lastTest : undefined,
      hasApiApp: !!product.apiAppId,
      user: { name: user.person.name, email: user.person.email }
    };
  }

  // Journey ----------------------------------------------------------------------------------------------------------

  public async acceptNotice(): Promise<void> {
    const done = await this._demandOwner();
    await this._deps.data.aiConnection.write<IStoredConsent>('consent', { ...done, version: NOTICE_VERSION });
  }

  /** Asks for a token of each API and stores that both are approved. Can open a sign-in page. */
  public async checkApprovals(options: ICallOptions = {}): Promise<IApprovals> {
    const done = await this._demandOwner();
    await this._demandNotice();
    const resource = buildApiResource(product.apiAppId ?? '');
    const tell = async (work: Promise<unknown>): Promise<AiError | undefined> => {
      try {
        await work;
        return undefined;
      } catch (error) {
        if (error instanceof AiError && (error.problem === 'token_not_approved' || error.problem === 'token_api_not_found' || error.problem === 'azure_not_approved')) {
          return error;
        }
        throw error;
      }
    };
    // One after the other: each can open a sign-in window.
    const api = await tell(requestToken(this._deps.host, resource, options));
    const azure = await tell(this._deps.azure.open(options));
    const setup = await this._readSetup();
    await this._writeSetup({ ...setup, approved: api || azure ? undefined : done });
    return { api, azure };
  }

  public async listSubscriptions(options: ICallOptions = {}): Promise<IAzureSubscription[]> {
    await this._demandOwner();
    await this._demandNotice();
    return this._deps.installer.listSubscriptions(this._deps.host.tenantId, options);
  }

  /** Starts the Bicep template in the subscription of the customer. `followRun` waits for the result. */
  public async install(choices: IInstallChoices, onStage: OnStage, options: ICallOptions = {}): Promise<void> {
    const done = await this._demandOwner();
    const wrong = findWrongChoice(choices);
    if (wrong) {
      throw new AiError('install_choice', { backendCode: wrong });
    }
    onStage('files');
    const release = await this.checkRelease('install');
    const { subscriptionId, resourceGroup, area, region, monthlyQuestions, alertEmail, monthlyBudget, isLocked } = choices;
    await this._start('install', { subscriptionId, resourceGroup }, region, release, {
      ...(await this._templateParameters(area)), installationType: 'New', location: region, modelLocation: region,
      monthlyQuestionCeiling: monthlyQuestions, alertEmail, monthlyBudget, protectFromDeletion: isLocked
    }, done, onStage, options);
  }

  /** Another version of the program code, or the signed-in person as a new AI administrator. Nothing else changes in Azure. */
  public async changeInstallation(kind: Exclude<RunKind, 'install'>, onStage: OnStage, options: ICallOptions = {}): Promise<void> {
    const done = await this._demandOwner();
    const { code, processingArea: area } = await this._readConnection();
    onStage('files');
    const release = await this.checkRelease(kind === 'administrator' ? 'install' : kind);
    // Without a lock here: a lock that exists stays, and a missing one was a decision.
    const parameters: ITemplate['parameters'] = kind === 'administrator'
      ? { ...(await this._templateParameters(area === 'unknown' ? 'eu' : area)), installationType: 'Update', protectFromDeletion: false } : { location: code.region };
    await this._start(kind, code, undefined, release, parameters, done, onStage, options);
  }

  /** One look at the run that this app has started. Enters the result when it is there. */
  public async checkRun(options: ICallOptions = {}): Promise<InstallProgress> {
    await this._demandOwner();
    await this._demandNotice();
    const { connection, reader } = this._deps;
    const { run } = await this._readSetup();
    if (!run) {
      return 'none';
    }
    const found = await reader.read(run, await connection.getPlace(), run.kind !== 'install', options);
    if (!found) {
      throw new AiError('azure_failed', { backendCode: 'DeploymentNotFound' });
    }
    const progress = run.kind === 'install' ? await this._enter(found, options.signal) : await this._finishChange(found, run, options.signal);
    if (progress === 'done') {
      await this._writeSetup({ ...(await this._readSetup()), run: undefined });
    }
    return progress;
  }

  /** Looks for an installation that already exists for this site, for example after "Disconnect". */
  public async findInstallation(options: ICallOptions = {}): Promise<InstallProgress> {
    await this._demandOwner();
    await this._demandNotice();
    const found = await this._deps.reader.find(await this._deps.connection.getPlace(), options);
    return found ? this._enter(found, options.signal) : 'none';
  }

  /** Looks again and again until the run is finished. `false`: nothing to follow, or it took longer than the time limit. */
  public async followRun(onProgress: (progress: InstallProgress) => void, signal: AbortSignal): Promise<boolean> {
    const start = Date.now();
    let startingSince: number | undefined;
    while (Date.now() - start < AZURE_TIMES.follow) {
      const progress = await this.checkRun({ signal });
      if (signal.aborted) {
        throw new AiError('cancelled');
      }
      onProgress(progress);
      if (progress === 'done' || progress === 'none') {
        return progress === 'done';
      }
      startingSince = progress === 'starting' ? startingSince ?? Date.now() : undefined;
      if (startingSince !== undefined && Date.now() - startingSince >= AZURE_TIMES.backendStart) {
        throw new AiError('unreachable');
      }
      await pause(AZURE_TIMES.poll, signal);
    }
    return false;
  }

  private async _templateParameters(area: InstallArea): Promise<ITemplate['parameters']> {
    const place = await this._deps.connection.getPlace();
    if (!product.apiAppId) {
      throw new AiError('app_id_missing');
    }
    return { installCode: createInstallCode(place, product.apiAppId), processingScope: area === 'global' ? 'GlobalStandard' : 'DataZoneStandard' };
  }

  private async _start(
    kind: RunKind, { subscriptionId, resourceGroup }: Pick<IInstallTarget, 'subscriptionId' | 'resourceGroup'>, region: string | undefined, release: ICheckedRelease,
    parameters: ITemplate['parameters'], done: IDone, onStage: OnStage, options: ICallOptions
  ): Promise<void> {
    const target: IInstallTarget = { subscriptionId, resourceGroup, deployment: `helpdesk-ai-${done.at.replace(/\D/g, '').slice(0, 14)}` };
    const before = await this._readSetup();
    // Stored first: whatever happens to this browser, somebody can follow the run.
    await this._writeSetup({ ...before, run: { ...done, ...target, kind, version: release.version } });
    try {
      await this._deps.installer.start(target, region, { content: release.template, parameters: { ...parameters, _artifactsLocation: release.templateUrl } }, onStage, options);
    } catch (error) {
      // After a lost answer the run may exist.
      if (!(error instanceof AiError && error.problem === 'azure_unavailable')) {
        await this._writeSetup({ ...(await this._readSetup()), run: undefined });
      }
      throw error;
    }
  }

  /** Progress of a run; a failed one is an error with the message of Azure. `undefined`: it succeeded. */
  private _progressOf(found: Installation): 'running' | undefined {
    if (found.state === 'failed') {
      throw new AiError('azure_failed', { backendCode: found.code, detail: found.message, reference: found.reference });
    }
    return found.state === 'running' ? 'running' : undefined;
  }

  private async _enter(found: Installation, signal?: AbortSignal): Promise<InstallProgress> {
    const progress = this._progressOf(found);
    if (progress || found.state !== 'succeeded') {
      return 'running';
    }
    if (signal?.aborted) {
      throw new AiError('cancelled');
    }
    return this._unlessStarting(() => this._connect(found.connectionCode ?? '', found.processingArea ?? 'unknown', signal));
  }

  /** After a change of the program code, the new version must answer. */
  private async _finishChange(found: Installation, run: IStoredRun, signal?: AbortSignal): Promise<InstallProgress> {
    if (this._progressOf(found)) {
      return 'running';
    }
    const { connection, data } = this._deps;
    const stored = await this._readConnection();
    return this._unlessStarting(async () => {
      const health = await connection.createClient(stored).getHealth({ signal });
      if (health.backend_version !== run.version) {
        throw new AiError('unreachable');
      }
      await data.aiConnection.write<IStoredConnection>('connection', { ...stored, code: { ...stored.code, backend: health.backend_version, contract: health.contract_version } });
      await this._writeAppSettings({ BackendVersion: health.backend_version });
      connection.forget();
    });
  }

  private async _unlessStarting(work: () => Promise<void>): Promise<InstallProgress> {
    try {
      await work();
      return 'done';
    } catch (error) {
      if (error instanceof AiError && STARTING.indexOf(error.problem) >= 0) {
        return 'starting';
      }
      throw error;
    }
  }

  /** Checks the result of the template, writes HD_AppSettings and stores the connection as "waiting". Users notice nothing. */
  private async _connect(text: string, processingArea: ProcessingArea, signal?: AbortSignal): Promise<void> {
    const done = await this._demandOwner();
    const { connection, data, getServices } = this._deps;
    const code = readConnectionCode(text, await connection.getPlace());
    const health = await connection.createClient({ code }).getHealth({ signal });
    checkHealth(health, connection.supported);
    const before = await data.aiConnection.read<IStoredConnection>('connection');
    // First the settings list: only when it is written does the step count as finished.
    const undoSettings = await this._writeInstalledSettings({
      ...endpointValues(code.endpoint),
      ApiAppId: code.appId.toLowerCase(),
      ApiResource: buildApiResource(code.appId),
      TenantId: code.tenantId,
      SubscriptionId: code.subscriptionId,
      ResourceGroup: code.resourceGroup,
      Region: code.region,
      BackendVersion: health.backend_version
    });
    try {
      await data.aiConnection.write<IStoredConnection>('connection', {
        status: 'waiting', code: { ...code, backend: health.backend_version, contract: health.contract_version }, processingArea, enteredBy: done.by, enteredAt: done.at
      });
    } catch (error) {
      await undoSettings();
      throw error;
    }
    // Another backend has its own state.
    if (before?.code?.endpoint !== code.endpoint) {
      await data.aiConnection.remove('state');
      await data.aiConnection.remove('lastTest');
      if (before?.status === 'connected') {
        await getServices().audit.record({ action: 'AI Disconnected', title: 'Assistant', oldValue: before.code?.endpoint ?? '', newValue: '', details: 'Replaced by another installation.' });
      }
    }
    connection.forget();
  }

  /** Checks 5 and 6. Gets a token, so it may open a sign-in page; nothing typed is lost, because every step is stored. */
  public async testConnection(options: ICallOptions = {}): Promise<ConnectionTest> {
    const done = await this._demandOwner();
    const stored = await this._readConnection();
    const test = await this._deps.connection.createClient(stored).testConnection(options);
    await this._deps.data.aiConnection.write<IStoredTest>('lastTest', {
      ...done, overall: test.overall, endpoint: stored.code.endpoint, callerIsAdmin: !!test.caller_is_admin, backendVersion: test.backend_version,
      chatModelVersion: test.chat_model_version ?? undefined, modelRetirementDate: test.model_retirement_date ?? undefined,
      parts: test.parts.map(({ part, result, code, fix_owner }) => ({ part, result, code, fix_owner }))
    });
    if (stored.code.backend !== test.backend_version || stored.code.contract !== test.contract_version) {
      await this._deps.data.aiConnection.write<IStoredConnection>('connection', {
        ...stored, code: { ...stored.code, backend: test.backend_version, contract: test.contract_version }
      });
      this._deps.connection.forget();
    }
    return test;
  }

  /** The only save rule of the contract: `overall` is `ok` or `warning`. AI stays off for users until it is switched on. */
  public async saveConnection(): Promise<void> {
    const done = await this._demandOwner();
    const { data, connection, getServices } = this._deps;
    const stored = await this._readConnection();
    const test = await data.aiConnection.read<IStoredTest>('lastTest');
    if (!test || test.endpoint !== stored.code.endpoint) {
      throw new AiError('test_missing');
    }
    if (test.overall !== 'ok' && test.overall !== 'warning') {
      throw new AiError('test_failed');
    }
    const state = await data.aiConnection.read<IStoredState>('state');
    if (!state) {
      await data.aiConnection.write<IStoredState>('state', { ...done, state: 'off' });
    }
    await data.aiConnection.write<IStoredConnection>('connection', { ...stored, status: 'connected', savedBy: done.by, savedAt: done.at });
    connection.forget();
    if (stored.status !== 'connected') {
      await getServices().audit.record({ action: 'AI Connected', title: 'Assistant', oldValue: '', newValue: stored.code.endpoint, details: `Backend ${test.backendVersion}` });
    }
  }

  public async setProcessingArea(processingArea: ProcessingArea): Promise<void> {
    await this._demandOwner();
    const stored = await this._readConnection();
    await this._deps.data.aiConnection.write<IStoredConnection>('connection', { ...stored, processingArea });
    this._deps.connection.forget();
  }

  // State and limits ---------------------------------------------------------------------------------------------------

  /** Also repairs the copy of the state in SharePoint when the backend says something else. */
  public async getSettings(options: ICallOptions = {}): Promise<BackendSettings> {
    const done = await this._demandOwner();
    const settings = await (await this._getClient()).getSettings(options);
    await this._keepState(settings, done);
    return settings;
  }

  public async updateSettings(change: BackendSettingsUpdate, options: ICallOptions = {}): Promise<BackendSettings> {
    const done = await this._demandOwner();
    const before = await this._deps.data.aiConnection.read<IStoredState>('state');
    const settings = await (await this._getClient()).updateSettings(change, options);
    await this._keepState(settings, done);
    const newValue = change.state !== undefined ? settings.state
      : `${settings.monthly_question_limit} a month, ${settings.daily_questions_per_user} per person and day`;
    await this._deps.getServices().audit.record({
      action: 'AI State Changed', title: 'Assistant', oldValue: change.state !== undefined ? before?.state ?? 'off' : '', newValue,
      details: change.state !== undefined ? 'State' : 'Limits'
    });
    return settings;
  }

  // Release files ----------------------------------------------------------------------------------------------------

  public get canCheckRelease(): boolean {
    return this._deps.release.isAvailable;
  }

  /** Only after a click: the publisher's server receives a normal web request. */
  public async checkRelease(purpose: ReleasePurpose): Promise<ICheckedRelease> {
    await this._demandOwner();
    await this._demandNotice();
    const list = await this._readReleaseList();
    return this._deps.release.check(list, purpose, this._deps.connection.supported);
  }

  /** Newest version and security notices, without downloading the files. */
  public async checkForUpdates(): Promise<IReleaseList> {
    await this._demandOwner();
    return this._readReleaseList();
  }

  /** For the notice on the dashboard. Reads the stored result only; nothing leaves the organisation. */
  public async getAppUpdate(): Promise<IAppUpdate | undefined> {
    await this._demandOwner();
    return this._findAppUpdate(await this._readSetup());
  }

  public async setAutoCheck(isOn: boolean): Promise<void> {
    await this._demandOwner();
    await this._writeSetup({ ...(await this._readSetup()), releaseAutoCheck: isOn, releaseTriedAt: undefined });
  }

  /** Called when a supervisor opens the app. Does something only for a site owner, only if one of them switched it on, and once a week. */
  public async checkForUpdatesWhenDue(): Promise<void> {
    const { isSiteOwner } = await this._deps.getServices().users.getCurrentUser();
    if (!isSiteOwner || !this.canCheckRelease) {
      return;
    }
    const setup = await this._readSetup();
    const last = Math.max(...[setup.releaseCheckedAt, setup.releaseTriedAt].map(at => (at ? Date.parse(at) : 0)));
    if (!setup.releaseAutoCheck || this._now().getTime() - last < AUTO_CHECK_DAYS * 24 * 3600000) {
      return;
    }
    await this._writeSetup({ ...setup, releaseTriedAt: this._now().toISOString() });
    await this._readReleaseList();
  }

  private _findAppUpdate({ releaseAppVersion: available }: IStoredSetup): IAppUpdate | undefined {
    const installed = this._deps.host.appVersion;
    return available && compareVersions(available, installed) > 0 ? { installed, available } : undefined;
  }

  private async _readReleaseList(): Promise<IReleaseList> {
    const setup = await this._readSetup();
    const list = await this._deps.release.readList(setup.releaseSequence ?? 0);
    await this._writeSetup({
      ...setup, releaseSequence: list.sequence, releaseIssuedAt: list.issuedAt, releaseAppVersion: list.appVersion, releaseCheckedAt: this._now().toISOString()
    });
    return list;
  }

  // Disconnect -------------------------------------------------------------------------------------------------------

  /**
   * Switches the backend off, then removes the connection. The Azure resources stay and can keep costing money.
   * `isBackendOff` is false when the backend could not be told: the address still answers to valid tokens until it is deleted.
   */
  public async disconnect(options: ICallOptions = {}): Promise<{ isBackendOff: boolean }> {
    await this._demandOwner();
    const { data, connection, getServices } = this._deps;
    const info = await connection.getInfo();
    let isBackendOff = false;
    if (info.connection && info.status !== 'invalid') {
      try {
        isBackendOff = (await connection.createClient(info.connection).updateSettings({ state: 'off' }, options)).state === 'off';
      } catch {
        // Told to the administrator. The removal must also work when Azure is gone.
      }
    }
    await data.aiConnection.remove('connection');
    await this._writeAppSettings({
      ...endpointValues(''), ApiResource: '', SubscriptionId: '', ResourceGroup: '', Region: '', BackendVersion: ''
    });
    connection.forget();
    await data.aiConnection.remove('state');
    await data.aiConnection.remove('lastTest');
    await this._writeSetup({ ...(await this._readSetup()), run: undefined });
    await getServices().audit.record({
      action: 'AI Disconnected', title: 'Assistant', oldValue: info.connection?.code?.endpoint ?? '', newValue: '', details: isBackendOff ? 'Backend switched off' : 'Backend not reached'
    });
    return { isBackendOff };
  }

  // Helpers ----------------------------------------------------------------------------------------------------------

  private async _demandOwner(): Promise<IDone> {
    const { person, isSiteOwner } = await this._deps.getServices().users.getCurrentUser();
    if (!isSiteOwner) {
      throw new AiError('site_owner_only');
    }
    return { by: person.name, at: this._now().toISOString() };
  }

  private _now(): Date {
    return this._deps.now ? this._deps.now() : new Date();
  }

  private async _demandNotice(): Promise<void> {
    if ((await this._deps.data.aiConnection.read<IStoredConsent>('consent'))?.version !== NOTICE_VERSION) {
      throw new AiError('notice_missing');
    }
  }

  /** Writes the result of the installation, or fails and leaves the old values. Returns the way back. */
  private async _writeInstalledSettings(values: AppSettingValues): Promise<() => Promise<void>> {
    const { appSettings } = this._deps.data;
    let old: AppSettingValues = {};
    const undo = (): Promise<void> => appSettings.write(old).catch(() => undefined);
    try {
      const before = await appSettings.read();
      old = Object.fromEntries((Object.keys(values) as (keyof AppSettingValues)[]).map(key => [key, before[key] ?? '']));
      await appSettings.write(values);
    } catch (error) {
      await undo();
      throw new AiError('settings_not_saved', { backendCode: error instanceof AppError ? error.code : undefined });
    }
    return undo;
  }

  /** For removing the values. The connection itself is gone without it. */
  private async _writeAppSettings(values: AppSettingValues): Promise<void> {
    try {
      await this._deps.data.appSettings.write(values);
    } catch (error) {
      console.warn(`[Helpdesk] App settings not written: ${error instanceof Error ? error.name : 'unexpected'}`);
    }
  }

  private async _readConnection(): Promise<IStoredConnection> {
    this._deps.connection.forget();
    const { status, connection, problem } = await this._deps.connection.getInfo();
    if (!connection || status === 'none') {
      throw new AiError('not_connected');
    }
    // An old backend can still be tested after its update; every other fault means that the row cannot be trusted.
    if (status === 'invalid' && problem !== 'backend_too_old') {
      throw new AiError(problem ?? 'code_fields');
    }
    return connection;
  }

  private async _getClient(): Promise<AiClient> {
    const { status, connection } = await this._deps.connection.getInfo();
    if (status !== 'connected' || !connection) {
      throw new AiError('not_connected');
    }
    return this._deps.connection.createClient(connection);
  }

  private async _keepState({ state }: BackendSettings, done: IDone): Promise<void> {
    const { aiConnection } = this._deps.data;
    if ((await aiConnection.read<IStoredState>('state'))?.state !== state) {
      await aiConnection.write<IStoredState>('state', { ...done, state });
      this._deps.connection.forget();
    }
  }

  private async _readSetup(): Promise<IStoredSetup> {
    return (await this._deps.data.aiConnection.read<IStoredSetup>('setup')) ?? {};
  }

  private _writeSetup(setup: IStoredSetup): Promise<void> {
    return this._deps.data.aiConnection.write<IStoredSetup>('setup', setup);
  }
}
