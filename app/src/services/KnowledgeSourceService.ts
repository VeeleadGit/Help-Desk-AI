import { AppError, type IDocumentContent, type IInspectedSite, type IKnowledgeSource, type ISourceDocument, MAX_KNOWLEDGE_SOURCES } from '../domain';
import type { IAuditService, IKnowledgeSourceService } from './contracts';
import type { ServiceContext } from './ServiceContext';

const KEY = 'sources';
const isSame = (a: IKnowledgeSource, b: Pick<IKnowledgeSource, 'siteId' | 'libraryId'>): boolean => a.siteId === b.siteId && a.libraryId === b.libraryId;

/** The list lies beside the connection to Azure: everybody reads it, and SharePoint lets only owners of the site write it. */
export class KnowledgeSourceService implements IKnowledgeSourceService {
  public constructor(private readonly _context: ServiceContext, private readonly _audit: IAuditService) {}

  public async list(): Promise<IKnowledgeSource[]> {
    return (await this._context.data.aiConnection.read<IKnowledgeSource[]>(KEY)) ?? [];
  }

  public inspect(address: string): Promise<IInspectedSite> {
    return this._context.data.sites.inspect(address);
  }

  public async add(site: IInspectedSite, libraryId: string): Promise<IKnowledgeSource[]> {
    const library = site.libraries.find(({ id }) => id === libraryId);
    if (!library) {
      throw new AppError('validation', 'The library is not part of the site.');
    }
    const current = await this.list();
    const source: IKnowledgeSource = {
      siteId: site.siteId, siteTitle: site.title, siteUrl: site.url, libraryId, libraryTitle: library.title, libraryUrl: library.url,
      addedBy: (await this._context.getUser()).person.name, addedAt: this._context.now().toISOString()
    };
    if (current.some(item => isSame(item, source))) {
      throw new AppError('rule', 'The library is in the list.', { rule: 'sourceKnown' });
    }
    if (current.length >= MAX_KNOWLEDGE_SOURCES) {
      throw new AppError('rule', 'The list is full.', { rule: 'sourceLimit' });
    }
    return this._write([...current, source], 'Config Added', source);
  }

  public async remove(source: IKnowledgeSource): Promise<IKnowledgeSource[]> {
    return this._write((await this.list()).filter(item => !isSame(item, source)), 'Config Deleted', source);
  }

  public async search(text: string, top: number): Promise<ISourceDocument[]> {
    const sources = await this.list();
    return sources.length > 0 ? this._context.data.sites.searchDocuments(text, sources, top) : [];
  }

  public read(document: ISourceDocument): Promise<IDocumentContent> {
    return this._context.data.sites.readDocument(document);
  }

  private async _write(next: IKnowledgeSource[], action: 'Config Added' | 'Config Deleted', { siteTitle, libraryTitle, libraryUrl }: IKnowledgeSource): Promise<IKnowledgeSource[]> {
    await this._context.data.aiConnection.write(KEY, next);
    const name = `${siteTitle} / ${libraryTitle}`;
    await this._audit.record({ action, title: 'Knowledge source', ...(action === 'Config Added' ? { newValue: name } : { oldValue: name }), details: libraryUrl });
    return next;
  }
}
