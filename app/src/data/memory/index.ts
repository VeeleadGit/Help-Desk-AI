import type { IDataContext } from '../contracts';
import { MemoryKnowledgeStore } from './knowledge';
import {
  MemoryAiConnectionStore, MemoryAppSettingsStore, MemoryAiLogStore, MemoryAuditStore, MemoryEmailLogStore, MemoryErrorLogStore, MemoryIdentityStore,
  MemoryNotificationStore, MemoryReferenceStore, MemorySettingsStore, MemorySiteFinder, MemoryUserStateStore
} from './lists';
import { type IMemoryOptions, MemoryDatabase } from './MemoryDatabase';
import type { IMemorySeed } from './seed';
import { MemoryCommentStore, MemoryTicketLinkStore, MemoryTicketStore } from './tickets';

export * from './seed';
export { MemoryDatabase, type IMemoryOptions } from './MemoryDatabase';

/** All stores on one in-memory database. Used by tests and by the demo; not part of the product bundle. */
export function createMemoryData(seed: IMemorySeed, options: IMemoryOptions): { data: IDataContext; db: MemoryDatabase } {
  const db = new MemoryDatabase(seed, options);
  return {
    db,
    data: {
      tickets: new MemoryTicketStore(db),
      links: new MemoryTicketLinkStore(db),
      comments: new MemoryCommentStore(db, 'comments'),
      notes: new MemoryCommentStore(db, 'notes'),
      knowledge: new MemoryKnowledgeStore(db),
      reference: new MemoryReferenceStore(db),
      settings: new MemorySettingsStore(db),
      notifications: new MemoryNotificationStore(db),
      audit: new MemoryAuditStore(db),
      aiLog: new MemoryAiLogStore(db),
      aiConnection: new MemoryAiConnectionStore(db),
      appSettings: new MemoryAppSettingsStore(db),
      emailLog: new MemoryEmailLogStore(db),
      errorLog: new MemoryErrorLogStore(db),
      sites: new MemorySiteFinder(db),
      userState: new MemoryUserStateStore(db),
      identity: new MemoryIdentityStore(db),
    }
  };
}
export { EVERYONE, MemoryMembers } from './MemoryMembers';
export { MemoryProvisioner } from './MemoryProvisioner';
