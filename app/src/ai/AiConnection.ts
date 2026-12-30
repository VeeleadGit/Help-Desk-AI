import type { IDataContext } from '../data/contracts';
import { endpointValues, type IsoDate } from '../domain';
import { product } from '../product';
import type { IHostContext } from '../shell/hostContext';
import { AiClient } from './AiClient';
import { checkConnectionFields, type IConnectionCode, type IExpectedPlace } from './codes';
import type { BackendState } from './contract';
import { AiError, type AiProblem } from './errors';
import { checkBackendVersions, type ISupportedVersions } from './versions';

/** Where the model may process text, as chosen in the setup window. */
export type ProcessingArea = 'eu' | 'us' | 'apac' | 'global' | 'unknown';
export const PROCESSING_AREAS: readonly ProcessingArea[] = ['eu', 'us', 'apac', 'global', 'unknown'];

/** Row `connection` of HD_AIConnection. `waiting` = the address answered, but the test has not been passed: users notice nothing. */
export interface IStoredConnection {
  status: 'waiting' | 'connected';
  code: IConnectionCode;
  processingArea: ProcessingArea;
  enteredBy: string;
  enteredAt: IsoDate;
  savedBy?: string;
  savedAt?: IsoDate;
}

/** Row `state`: a copy of the backend's state, so that no browser has to ask the backend before the first question. */
export interface IStoredState {
  state: BackendState;
  by: string;
  at: IsoDate;
}

export interface IConnectionInfo {
  /** `invalid`: a row exists, but it does not belong to this site or was changed. It is never used. */
  status: 'none' | 'waiting' | 'connected' | 'invalid';
  connection?: IStoredConnection;
  /** Why the row is not used. */
  problem?: AiProblem;
  state: BackendState;
  stateRow?: IStoredState;
}

const KEEP_MS = 60000;

/**
 * The stored connection. Checks 1 to 3 run every time it is read, because a site owner can edit the row (SEC-1).
 * Reading it calls SharePoint only: no backend, no token.
 */
export class AiConnection {
  private _cached: { info: Promise<IConnectionInfo>; until: number } | undefined;
  private _place: Promise<IExpectedPlace> | undefined;

  public constructor(private readonly _host: IHostContext, private readonly _data: IDataContext) {}

  public get supported(): ISupportedVersions {
    return { app: this._host.appVersion, minimumBackend: product.minimumBackendVersion, contract: product.contractVersion };
  }

  public getPlace(): Promise<IExpectedPlace> {
    if (!this._place) {
      const place = this._data.aiConnection.getTarget().then(({ siteId, libraryId }) => ({
        siteId, libraryId, tenantId: this._host.tenantId, sharePointOrigin: this._host.sharePointOrigin, appId: product.apiAppId ?? undefined
      }));
      place.catch(() => { this._place = undefined; });
      this._place = place;
    }
    return this._place;
  }

  public getInfo(): Promise<IConnectionInfo> {
    if (!this._cached || this._cached.until < Date.now()) {
      const info = this._read();
      info.catch(() => { this._cached = undefined; });
      this._cached = { info, until: Date.now() + KEEP_MS };
    }
    return this._cached.info;
  }

  /** After a change of a row. */
  public forget(): void {
    this._cached = undefined;
  }

  /** Client for users. Throws `not_connected` unless the connection was tested and saved. */
  public async getClient(): Promise<AiClient> {
    const { status, connection } = await this.getInfo();
    if (status !== 'connected' || !connection) {
      throw new AiError('not_connected');
    }
    return this.createClient(connection);
  }

  public createClient(connection: Pick<IStoredConnection, 'code'>): AiClient {
    return new AiClient(this._host, connection.code.endpoint, connection.code.appId);
  }

  /** An admin changed the address in HD_AppSettings and it passed the checks: every other user reads it from here. */
  private async _publish(connection: IStoredConnection): Promise<void> {
    try {
      await this._data.aiConnection.write<IStoredConnection>('connection', connection);
      await this._data.appSettings.write(endpointValues(connection.code.endpoint));
    } catch {
      // Not an admin, or SharePoint is busy: the next admin who opens the app tries again.
    }
  }

  private async _read(): Promise<IConnectionInfo> {
    const stored = await this._data.aiConnection.read<IStoredConnection>('connection');
    if (!stored) {
      return { status: 'none', state: 'off' };
    }
    // HD_AppSettings holds the address that the app calls. Only admins can read it; see `_publish`.
    const endpoint = (await this._data.appSettings.read().catch(() => ({ FunctionAppUrl: undefined }))).FunctionAppUrl?.replace(/\/+$/, '');
    const connection: IStoredConnection = endpoint && typeof stored.code === 'object' && stored.code !== null
      ? { ...stored, code: { ...stored.code, endpoint } }
      : stored;
    const [place, stateRow] = await Promise.all([this.getPlace(), this._data.aiConnection.read<IStoredState>('state')]);
    const state = stateRow?.state === 'everyone' || stateRow?.state === 'admins' ? stateRow.state : 'off';
    try {
      if (typeof connection.code !== 'object' || connection.code === null || connection.code.v !== 1) {
        throw new AiError('code_fields');
      }
      checkConnectionFields(connection.code, place);
      // After an update of the app, an old backend is no longer called. The helpdesk itself continues.
      checkBackendVersions(connection.code.backend, connection.code.contract, this.supported);
    } catch (error) {
      if (error instanceof AiError) {
        return { status: 'invalid', connection, problem: error.problem, state, stateRow };
      }
      throw error;
    }
    if (connection !== stored) {
      await this._publish(connection);
    }
    return { status: connection.status === 'connected' ? 'connected' : 'waiting', connection, state, stateRow };
  }
}

