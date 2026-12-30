/** What the app needs from its host. The web part supplies the real one; tests and the demo supply their own. */
export interface IHostContext {
  /** Version of the package. */
  appVersion: string;
  tenantId: string;
  /** `https://<tenant>.sharepoint.com` */
  sharePointOrigin: string;
  /** Page address without its hash. */
  pageUrl: string;
  /** `en-us` */
  cultureName: string;
  openedIn: 'sharepoint' | 'teams' | 'demo';
  /**
   * Entra token for a resource such as `api://<host>/<appId>`. May redirect the whole page to sign in:
   * save unsent text first, and call it only after a user action.
   */
  getAccessToken(resource: string, claims?: string): Promise<string>;
  /** E-mail from the mailbox of the signed-in person through Microsoft Graph. Missing where the host cannot send. */
  sendMail?(mail: { to: string; subject: string; text: string; html: string }): Promise<void>;
  /** `fetch` through the SPFx HttpClient, always with `redirect: 'error'`. Adds no headers and never repeats a call. */
  fetch(url: string, init?: IHostRequest): Promise<IHostResponse>;
}

export interface IHostRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

/** The part of `Response` that the app uses. */
export interface IHostResponse {
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
  /** For checking the hash of a release file. */
  arrayBuffer?(): Promise<ArrayBuffer>;
}
