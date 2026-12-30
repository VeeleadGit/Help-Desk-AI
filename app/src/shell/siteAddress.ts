import type { BaseComponentContext } from '@microsoft/sp-component-base';

/** Small functions that the start of the web part and of the library need before the app itself is loaded. */
export function sharePointOrigin(context: BaseComponentContext): string {
  return new URL(context.pageContext.web.absoluteUrl).origin;
}

/** Only a site in the same SharePoint: another host would receive the user's requests. */
export function isSiteAddress(text: string, origin: string): boolean {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'https:' && url.origin === origin && !url.search && !url.hash && !url.username && !/\/(_|SitePages|Lists)/i.test(url.pathname);
  } catch {
    return false;
  }
}

/** Only a page in the same SharePoint: the address goes into messages to other people. */
export function pageAddress(text: string | undefined, origin: string): string | undefined {
  try {
    const url = new URL((text ?? '').trim());
    return url.protocol === 'https:' && url.origin === origin ? `${url.origin}${url.pathname}` : undefined;
  } catch {
    return undefined;
  }
}
