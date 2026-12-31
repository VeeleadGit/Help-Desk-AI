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
  /** E-mail from the mailbox of the signed-in person through Microsoft Graph. Missing where the host cannot send. */
  sendMail?(mail: { to: string; subject: string; text: string; html: string }): Promise<void>;
}
