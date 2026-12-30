import type { ISeedArticle, MemoryDatabase } from '../../data/memory';
import type { Role } from '../../domain';
import { product } from '../../product';
import { createAppParts } from '../../shell/createAppParts';
import type { IHostContext } from '../../shell/hostContext';
import { createWorld, fakeHost, type ITestSession, type ITestWorld } from '../../testing/harness';
import { basicSeed, NETWORK, type people, VPN } from '../../testing/seed';
import { NOTICE_VERSION } from '../admin/AiAdminService';
import type { IStoredConnection, IStoredState } from '../AiConnection';
import type { IExpectedPlace } from '../codes';
import { readConnectionCode } from '../codes';
import type { BackendState } from '../contract';
import { FakeAzure } from '../fake/FakeAzure';
import { FakeBackend } from '../fake/FakeBackend';
import type { FakeRelease } from '../fake/FakeRelease';

export const PLACE: IExpectedPlace = {
  tenantId: '00000000-0000-0000-0000-000000000001', sharePointOrigin: 'https://contoso.sharepoint.com',
  siteId: 'contoso.sharepoint.com,11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222', libraryId: '33333333-3333-4333-8333-333333333333'
};

export function article(id: number, title: string, html: string, changes: Partial<ISeedArticle> = {}): ISeedArticle {
  return {
    id, key: `key-${id}`, etag: '1', title, summary: '', status: 'Published', categoryId: NETWORK, categoryName: 'Network', subCategoryId: VPN, subCategoryName: 'VPN',
    tags: [], author: { id: 5, name: 'Sue Supervisor', email: 'sue@contoso.com' }, createdAt: '2026-10-01T09:00:00Z', modifiedAt: '2026-11-02T09:00:00Z',
    publishedAt: '2026-11-02T09:00:00Z', rejectionReason: '', fileName: `a${id}.html`, url: `https://contoso.sharepoint.com/sites/helpdesk/HD_KnowledgeDocuments/a${id}.html`,
    fileType: 'html', version: '1.0', hasPublishedVersion: true, isArchived: false, html, ...changes
  };
}

export interface IAiWorld extends ITestWorld {
  backend: FakeBackend;
  azure: FakeAzure;
  db: MemoryDatabase;
}

export interface IAiWorldOptions {
  /** A connection that is tested and saved, with this state. */
  connected?: BackendState;
  articles?: ISeedArticle[];
  host?: Partial<IHostContext>;
  release?: FakeRelease;
}

/** The test world with a fake backend. The backend acts as the person who called `as` last. */
export function createAiWorld({ connected, articles, host, release }: IAiWorldOptions = {}): IAiWorld {
  let name: keyof typeof people = 'sue';
  const holder: { backend?: FakeBackend; azure?: FakeAzure } = {};
  const ai = (): Pick<IHostContext, 'fetch' | 'getAccessToken'> =>
    (holder.azure as FakeAzure).connect((holder.backend as FakeBackend).connect(release ? release.fetch : () => Promise.reject(new TypeError('Failed to fetch'))));
  const hostParts: Partial<IHostContext> = {
    fetch: (url, init) => ai().fetch(url, init), getAccessToken: (resource, claims) => ai().getAccessToken(resource, claims), ...host
  };
  const world = createWorld({ ...basicSeed(), articles: articles ?? [article(1, 'Reset the VPN client', '<p>Sign out of the VPN client, then sign in again.</p>')] }, hostParts);
  const backend = new FakeBackend({
    place: PLACE, now: world.clock.now, getUser: () => ({ id: name, isAdmin: name === 'sue' })
  });
  holder.backend = backend;
  product.apiAppId = backend.appId;
  const azure = new FakeAzure(backend, PLACE, world.clock.now);
  holder.azure = azure;
  if (connected) {
    const code = readConnectionCode(backend.connectionCode, PLACE);
    const connection: IStoredConnection = {
      status: 'connected', code, processingArea: 'eu', enteredBy: 'Sue Supervisor', enteredAt: '2026-12-01T09:00:00Z', savedBy: 'Sue Supervisor', savedAt: '2026-12-01T09:10:00Z'
    };
    const state: IStoredState = { state: connected, by: 'Sue Supervisor', at: '2026-12-01T09:10:00Z' };
    Object.assign(world.db.tables.aiConnection, {
      connection, state, setup: { approved: { by: 'Sue Supervisor', at: '2026-12-01T09:00:00Z' } }, consent: { version: NOTICE_VERSION, by: 'Sue Supervisor', at: '2026-12-01T08:00:00Z' }
    });
    backend.settings.state = connected;
  }
  return {
    ...world,
    backend,
    azure,
    as: (person: keyof typeof people, role?: Role): ITestSession => {
      const session = world.as(person, role);
      const parts = createAppParts({ host: fakeHost(hostParts), data: session.data, provisioner: world.provisioner, now: world.clock.now, aiRelease: release?.source });
      parts.services.users.setActiveRole(session.services.users.getActiveRole());
      name = person;
      return { parts, services: parts.services, data: session.data };
    }
  };
}
