import type { BaseComponentContext } from '@microsoft/sp-component-base';
import { setFormatOptions } from '../../components/format';
import { loadLocale } from '../../loc';
import { connectToSharePoint } from '../../shell/connectToSharePoint';
import { pageAddress, sharePointOrigin } from '../../shell/siteAddress';
import { HelpdeskRequests } from './HelpdeskRequests';
import type { IHelpdeskModule, IHelpdeskModuleOptions } from './types';

export async function connect(context: BaseComponentContext, options: IHelpdeskModuleOptions): Promise<IHelpdeskModule> {
  const { dataSiteUrl, helpdeskPageUrl } = options;
  const origin = sharePointOrigin(context);
  const parts = await connectToSharePoint({
    context,
    appVersion: context.manifest.version,
    dataSiteUrl,
    pageUrl: pageAddress(helpdeskPageUrl, origin) ?? pageAddress(dataSiteUrl, origin) ?? context.pageContext.web.absoluteUrl
  });
  const { cultureName } = parts.host;
  await loadLocale(cultureName);
  setFormatOptions({ cultureName, timeZone: (await parts.services.users.getSiteInfo()).timeZone.id });
  return new HelpdeskRequests(parts);
}
