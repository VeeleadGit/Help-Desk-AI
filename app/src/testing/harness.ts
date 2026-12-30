import { createMemoryData, type IMemorySeed, type MemoryDatabase, MemoryProvisioner } from '../data/memory';
import type { IDataContext } from '../data/contracts';
import type { Role } from '../domain';
import { createAppParts } from '../shell/createAppParts';
import type { IAppParts } from '../shell/context';
import type { IHostContext } from '../shell/hostContext';
import { basicSeed, people, START } from './seed';

/** A clock that tests move by hand. */
export class TestClock {
  public time: number = START.getTime();
  public now = (): Date => new Date(this.time);
  public addHours(hours: number): void {
    this.time += hours * 3600000;
  }
}

export interface ITestSession {
  parts: IAppParts;
  services: IAppParts['services'];
  data: IDataContext;
}

export interface ITestWorld {
  db: MemoryDatabase;
  clock: TestClock;
  provisioner: MemoryProvisioner;
  /** Signs in as somebody, in a new browser. All sessions share the lists. */
  as: (person: keyof typeof people, role?: Role) => ITestSession;
}

export function fakeHost(overrides: Partial<IHostContext> = {}): IHostContext {
  return {
    appVersion: '2.0.0', tenantId: '00000000-0000-0000-0000-000000000001', sharePointOrigin: 'https://contoso.sharepoint.com',
    pageUrl: 'https://contoso.sharepoint.com/sites/helpdesk/SitePages/Helpdesk.aspx', cultureName: 'en-us', openedIn: 'sharepoint',
    getAccessToken: () => Promise.reject(new Error('No sign-in in this test.')),
    fetch: () => Promise.reject(new Error('No network in this test.')),
    ...overrides
  };
}

/** Several people with real services on the same in-memory lists. Each call acts as the person of its session. */
export function createWorld(seed: IMemorySeed = basicSeed(), host: Partial<IHostContext> = {}): ITestWorld {
  const clock = new TestClock();
  const { data, db } = createMemoryData(seed, { currentUser: people.sue.email, now: clock.now });
  const provisioner = new MemoryProvisioner(db);
  return {
    db,
    clock,
    provisioner,
    as: (name, role) => {
      const { email, roles } = people[name];
      const own = actAs(data, db, email);
      const parts = createAppParts({ host: fakeHost(host), data: own, provisioner, now: clock.now });
      db.currentUser = email;
      parts.services.users.setActiveRole(role ?? roles[roles.length - 1] ?? 'requester');
      return { parts, services: parts.services, data: own };
    }
  };
}

/** Every store call first switches the shared database to the person of the session. */
function actAs(data: IDataContext, db: MemoryDatabase, email: string): IDataContext {
  const wrap = <T extends object>(store: T): T => new Proxy(store, {
    get: (target, name) => {
      const member = (target as Record<PropertyKey, unknown>)[name];
      return typeof member !== 'function' ? member : (...args: unknown[]) => {
        const work = db.call;
        // `call` waits before it works, so the person is set again at the moment of the work.
        const store = Object.create(target) as Record<string, unknown>;
        store._db = new Proxy(db, {
          get: (database, key) => (key === 'call'
            ? (action: () => unknown) => work.call(database, () => {
              database.currentUser = email;
              return action();
            })
            : Reflect.get(database, key, database)),
          set: (database, key, value) => Reflect.set(database, key, value, database)
        });
        return (member as (...values: unknown[]) => unknown).apply(store, args);
      };
    }
  });
  const result = {} as Record<string, unknown>;
  Object.keys(data).forEach(key => {
    result[key] = wrap((data as unknown as Record<string, object>)[key]);
  });
  return result as unknown as IDataContext;
}
