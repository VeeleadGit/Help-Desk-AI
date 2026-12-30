import { SPFx } from '@pnp/sp';
import type { BaseComponentContext } from '@microsoft/sp-component-base';
import type { IProvisioner } from '../../provisioning/contracts';
import { SharePointProvisioner } from '../../provisioning/SharePointProvisioner';
import type { IDataContext } from '../contracts';
import { SharePointCommentStore } from './CommentStore';
import { SharePointEmailLogStore } from './EmailLogStore';
import { SharePointErrorLogStore } from './ErrorLogStore';
import { SharePointIdentityStore } from './IdentityStore';
import { SharePointAiConnectionStore, SharePointAppSettingsStore, SharePointSettingsStore, SharePointUserStateStore } from './jsonStores';
import { SharePointKnowledgeStore } from './KnowledgeStore';
import { LIST } from './listNames';
import { SharePointAiLogStore, SharePointAuditStore, SharePointNotificationStore } from './logStores';
import { SharePointReferenceStore } from './ReferenceStore';
import { SharePointSite } from './SharePointSite';
import { SharePointSiteFinder } from './SiteFinder';
import { SharePointTicketLinkStore } from './TicketLinkStore';
import { SharePointTicketStore } from './TicketStore';

export interface ISharePointOptions {
  context: BaseComponentContext;
  /** Site that holds the lists, without a slash at the end. Always in the current tenant. */
  siteUrl: string;
  /** Page of the app, without its hash: base of links in messages. */
  pageUrl: string;
}

/** The connection of the app to its data site: all stores, and the setup of the lists. */
export async function createSharePointData(
  { context, siteUrl, pageUrl }: ISharePointOptions
): Promise<{ data: IDataContext; provisioner: IProvisioner }> {
  const site = new SharePointSite(siteUrl, SPFx(context));
  const tenantId = context.pageContext.aadInfo.tenantId.toString();
  return { data: createStores(site, pageUrl), provisioner: new SharePointProvisioner(site, { tenantId }) };
}

export function createStores(site: SharePointSite, pageUrl: string): IDataContext {
  return {
    tickets: new SharePointTicketStore(site),
    links: new SharePointTicketLinkStore(site),
    comments: new SharePointCommentStore(site, LIST.comments),
    notes: new SharePointCommentStore(site, LIST.notes),
    knowledge: new SharePointKnowledgeStore(site),
    reference: new SharePointReferenceStore(site),
    settings: new SharePointSettingsStore(site),
    notifications: new SharePointNotificationStore(site),
    audit: new SharePointAuditStore(site),
    aiLog: new SharePointAiLogStore(site),
    aiConnection: new SharePointAiConnectionStore(site),
    appSettings: new SharePointAppSettingsStore(site),
    emailLog: new SharePointEmailLogStore(site),
    errorLog: new SharePointErrorLogStore(site),
    sites: new SharePointSiteFinder(site),
    userState: new SharePointUserStateStore(site),
    identity: new SharePointIdentityStore(site, pageUrl)
  };
}
