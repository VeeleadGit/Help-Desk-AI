import '@pnp/sp/files';
import { Site } from '@pnp/sp/sites';
import { Web } from '@pnp/sp/webs';
import type { IDocumentContent, IInspectedSite, IKnowledgeSource, ISiteLibrary, ISourceDocument } from '../../domain';
import type { ISiteFinder } from '../contracts';
import { articleFromFile, searchWords, toHtml } from './articleFiles';
import { guard } from './errors';
import type { SharePointSite } from './SharePointSite';

interface ILibraryRow {
  Id: string;
  Title: string;
  ItemCount: number;
  RootFolder: { ServerRelativeUrl: string };
}

/** Libraries that hold no knowledge: files of pages and forms, and the own libraries of the helpdesk. */
const NOT_KNOWLEDGE = /\/(SiteAssets|Style Library|FormServerTemplates|HD_[^/]+)$/i;
/** What the app can turn into text. */
const READABLE = ['docx', 'html', 'htm', 'txt', 'md'];
const MAX_BYTES = 10 * 1024 * 1024;
const toGuid = (value: string): string => value.replace(/[{}]/g, '').toLowerCase();

/** Looks at another site of the same SharePoint with the rights of the signed-in person. Nothing is changed there. */
export class SharePointSiteFinder implements ISiteFinder {
  public constructor(private readonly _site: SharePointSite) {}

  public inspect(address: string): Promise<IInspectedSite> {
    return guard(async () => {
      // Refuses other hosts: the session of the person must not be used for a foreign address.
      const path = this._site.toPath(address.trim());
      const webUrl = await this._site.sp.site.getWebUrlFromPageUrl(this._site.toUrl(path));
      const [site, web, rows] = await Promise.all([
        Site([this._site.sp.site, webUrl]).select('Id')() as unknown as Promise<{ Id: string }>,
        Web([this._site.web, webUrl]).select('Id', 'Title', 'Url')() as unknown as Promise<{ Id: string; Title: string; Url: string }>,
        Web([this._site.web, webUrl]).lists.select('Id', 'Title', 'ItemCount', 'RootFolder/ServerRelativeUrl').expand('RootFolder')
          .filter('Hidden eq false and BaseTemplate eq 101').top(500)() as unknown as Promise<ILibraryRow[]>
      ]);
      const wanted = `${path.replace(/\/+$/, '')}/`.toLowerCase();
      const known = rows.filter(row => !NOT_KNOWLEDGE.test(row.RootFolder.ServerRelativeUrl));
      const libraries: ISiteLibrary[] = known.map(row => ({
        id: toGuid(row.Id), title: row.Title, url: this._site.toUrl(row.RootFolder.ServerRelativeUrl), documents: row.ItemCount
      }));
      const chosen = known.find(row => wanted.indexOf(`${row.RootFolder.ServerRelativeUrl}/`.toLowerCase()) === 0);
      return {
        siteId: `${new URL(this._site.url).hostname},${toGuid(site.Id)},${toGuid(web.Id)}`.toLowerCase(), title: web.Title, url: web.Url.replace(/\/+$/, ''),
        libraries, chosenId: chosen && toGuid(chosen.Id)
      };
    });
  }

  public searchDocuments(text: string, libraries: Pick<IKnowledgeSource, 'siteUrl' | 'libraryUrl'>[], top: number): Promise<ISourceDocument[]> {
    return guard(async () => {
      const words = searchWords(text);
      // A quotation mark cannot be part of a SharePoint address, so nothing in the list can add an operator to the query.
      const places = libraries.map(({ siteUrl, libraryUrl }) => ({ siteUrl, path: this._site.toPath(libraryUrl).replace(/\/+$/, '') })).filter(({ path }) => path && path.indexOf('"') < 0);
      if (words.length === 0 || places.length === 0) {
        return [];
      }
      const any = (items: string[]): string => `(${items.join(' OR ')})`;
      const { PrimarySearchResults: hits } = await this._site.sp.search({
        Querytext: `${any(words.map(word => `"${word}"`))} ${any(places.map(({ path }) => `path:"${this._site.origin}${path}"`))} ${any(READABLE.map(type => `FileExtension:${type}`))}`,
        SelectProperties: ['Title', 'Path', 'Size', 'LastModifiedTime'], RowLimit: Math.min(50, top * 2), TrimDuplicates: false
      });
      return (hits as unknown as { Title?: string; Path?: string; Size?: string | number; LastModifiedTime?: string }[]).flatMap(hit => {
        const path = this._pathOf(hit.Path ?? '');
        // The search takes the beginning of an address; "Guides" would also give "Guides old".
        const place = places.find(item => path.toLowerCase().indexOf(`${item.path}/`.toLowerCase()) === 0);
        if (!place || Number(hit.Size ?? 0) > MAX_BYTES) {
          return [];
        }
        const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]*$/, '');
        const time = Date.parse(hit.LastModifiedTime ?? '');
        return [{ title: hit.Title?.trim() || name, url: this._site.toUrl(path), siteUrl: place.siteUrl, modifiedAt: isNaN(time) ? undefined : new Date(time).toISOString() }];
      }).slice(0, top);
    });
  }

  public readDocument({ url, siteUrl }: ISourceDocument): Promise<IDocumentContent> {
    return guard(async () => {
      const path = this._site.toPath(url);
      const webUrl = this._site.origin + this._site.toPath(siteUrl);
      const file = Web([this._site.web, webUrl]).getFileByServerRelativePath(path);
      if (/\.docx$/i.test(path)) {
        return { kind: 'html', content: await toHtml(await file.getBuffer()) };
      }
      const text = await file.getText();
      return /\.html?$/i.test(path) ? { kind: 'html', content: articleFromFile(text) } : { kind: 'text', content: text };
    });
  }

  /** Search returns the address of a file as people read it, with spaces. Empty for another host. */
  private _pathOf(address: string): string {
    const { origin } = this._site;
    if (address.slice(0, origin.length + 1).toLowerCase() !== `${origin}/`.toLowerCase()) {
      return '';
    }
    const path = address.slice(origin.length);
    try {
      return /%20/.test(path) ? decodeURIComponent(path) : path;
    } catch {
      return path;
    }
  }
}
