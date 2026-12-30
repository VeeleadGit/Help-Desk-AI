import type { BaseComponentContext } from '@microsoft/sp-component-base';
import { HttpClient } from '@microsoft/sp-http';
import { createSharePointData } from '../data/sharepoint';
import type { IAppParts } from './context';
import { createAppParts } from './createAppParts';
import type { IHostContext } from './hostContext';
import { isSiteAddress, sharePointOrigin } from './siteAddress';

export interface IConnectOptions {
  context: BaseComponentContext;
  appVersion: string;
  /** Site that holds the data. Empty, or not an address in the same SharePoint = the site of the page. */
  dataSiteUrl?: string;
  /** Page of the app, for links in messages. */
  pageUrl: string;
  openedIn?: IHostContext['openedIn'];
}

/** The one place where the product meets the SharePoint Framework: used by the web part and by the helper library. */
export async function connectToSharePoint({ context, appVersion, dataSiteUrl, pageUrl, openedIn = 'sharepoint' }: IConnectOptions): Promise<IAppParts> {
  const { pageContext } = context;
  const origin = sharePointOrigin(context);
  const own = pageContext.web.absoluteUrl;
  const chosen = (dataSiteUrl ?? '').trim();
  const siteUrl = (chosen && isSiteAddress(chosen, origin) ? chosen : own).replace(/\/+$/, '');
  const host: IHostContext = {
    appVersion,
    tenantId: pageContext.aadInfo.tenantId.toString(),
    sharePointOrigin: origin,
    pageUrl,
    cultureName: pageContext.cultureInfo.currentUICultureName,
    openedIn,
    getAccessToken: async (resource, claims) => {
      const provider = await context.aadTokenProviderFactory.getTokenProvider();
      return provider.getToken(resource, claims ? { claims, useCachedToken: false } : undefined);
    },
    sendMail: async ({ to, subject, html }) => {
      const graph = await context.msGraphClientFactory.getClient('3');
      await graph.api('/me/sendMail').post({
        message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }] },
        saveToSentItems: true
      });
    },
    // HttpClient and not AadHttpClient: the latter sends every call that returns 403 a second time.
    fetch: (url, init = {}) => context.httpClient.fetch(url, HttpClient.configurations.v1, { ...init, redirect: 'error', credentials: 'omit' })
  };
  const { data, provisioner } = await createSharePointData({ context, siteUrl, pageUrl });
  return createAppParts({ host, data, provisioner });
}
