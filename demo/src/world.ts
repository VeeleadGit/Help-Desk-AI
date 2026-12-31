import type { IDataContext } from '../../app/src/data/contracts';
import { createMemoryData, EVERYONE, type ISeedPerson, type MemoryDatabase, MemoryMembers, MemoryProvisioner } from '../../app/src/data/memory';
import { AppError, ROLES } from '../../app/src/domain';
import type { ISetupOptions, ISetupProgress, ISetupResult } from '../../app/src/provisioning/contracts';
import { SCHEMA } from '../../app/src/provisioning/schema';
import { LEVELS, ROLE_GROUP } from '../../app/src/provisioning/permissions';
import { addStarterContent } from '../../app/src/provisioning/starterContent';
import type { IAppParts } from '../../app/src/shell/context';
import { createAppParts } from '../../app/src/shell/createAppParts';
import type { IDemoOptions } from './options';
import { createSeed, findSampleFile, siteOrigin, startTime } from './sampleData';

declare const DEMO_APP_VERSION: string;
const TENANT_ID = '00000000-0000-4000-8000-00000000d301';
/** The external auditor. */
const GUEST_ID = 61;
const LATENCY = { normal: 60, slow: 2000, failing: 200 };

/** All people of the demo work on the same lists: what an employee sends, the agent finds in the queue. */
export class DemoWorld {
  public readonly people: ISeedPerson[];
  private readonly _db: MemoryDatabase;
  private readonly _data: IDataContext;
  private readonly _provisioner: MemoryProvisioner;
  private readonly _openedAt = Date.now();
  private _skipped = 0;
  private _network: IDemoOptions['network'] = 'normal';

  public constructor({ site }: Pick<IDemoOptions, 'site'>) {
    const isInUse = site === 'ready';
    const full = createSeed();
    const people = full.people ?? [];
    const seed = isInUse
      ? full
      // Before the first setup nobody has a role; the site owner starts the setup.
      : { site: full.site, people: people.map(person => ({ ...person, roles: [] })) };
    const { data, db } = createMemoryData(seed, { currentUser: '', now: this.now });
    this._data = data;
    this._db = db;
    this.people = people;
    if (isInUse) {
      db.groupMembers.push({ role: 'requester', id: 8999, name: EVERYONE, kind: 'everyone' });
    }
    this._provisioner = new MemoryProvisioner(db, isInUse ? 'ready' : 'missing');
    for (const file of [...Object.values(db.tables.ticketFiles).flat(), ...[...db.tables.comments, ...db.tables.notes].flatMap(item => item.attachments)]) {
      const content = findSampleFile(file.url);
      if (content) {
        db.files[file.url] = content;
      }
    }
  }

  /** Runs on from the day of the sample. */
  public now = (): Date => new Date(startTime + Date.now() - this._openedAt + this._skipped);

  public skipHours(hours: number): void {
    this._skipped += hours * 3600000;
  }

  public setNetwork(network: IDemoOptions['network']): void {
    this._network = network;
  }

  /** As in SharePoint: whoever has the rights of a role also has those of the roles below it. */
  public addLowerRoles(personId: number): void {
    const person = this._db.tables.people.find(({ id }) => id === personId);
    if (person) {
      const order = ['requester', 'agent', 'supervisor'] as const;
      const highest = Math.max(-1, ...person.roles.map(role => order.indexOf(role)));
      person.roles = order.slice(0, highest + 1);
    }
  }

  /** The app for one person, as in a browser of their own. */
  public signIn(personId: number): IAppParts {
    const person = this.people.find(item => item.id === personId) ?? this.people[0];
    // Everything is shared with the other people except who is signed in, so that a late call never acts as somebody else.
    const db: MemoryDatabase = Object.create(this._db, {
      currentUser: { value: person.email, writable: true },
      call: { value: <T>(work: () => T) => this._call(work) }
    });
    const ownStore = <T extends object>(store: T): T => Object.create(store, { _db: { value: db } });
    const data = Object.fromEntries(Object.entries(this._data).map(([name, store]) => [name, ownStore(store as object)])) as unknown as IDataContext;
    const provisioner = Object.create(this._provisioner, {
      _db: { value: db },
      members: { value: new MemoryMembers(() => db) },
      state: { get: () => this._provisioner.state, set: value => { this._provisioner.state = value; } },
      run: { value: (options: ISetupOptions, onProgress: (progress: ISetupProgress) => void) => this._runSetup(options, onProgress, data, provisioner) }
    }) as MemoryProvisioner;
    return createAppParts({
      data,
      provisioner,
      now: this.now,
      host: {
        appVersion: DEMO_APP_VERSION, tenantId: TENANT_ID, sharePointOrigin: siteOrigin, pageUrl: db.tables.site.pageUrl ?? '', cultureName: 'en-us', openedIn: 'demo'
      }
    });
  }

  /** Content of a file on the pretended SharePoint site. */
  public findFile(url: string): Blob | undefined {
    return this._db.files[url] ?? (new URL(url).origin === siteOrigin ? findSampleFile(url) : undefined);
  }

  /** Stable key of the article behind an address, so that the demo can open it in the reader. */
  public findArticle(url: string): string | undefined {
    return this._db.tables.articles.find(article => article.url === url && !article.isArchived)?.key;
  }

  /** Shows the steps of the real setup, then does what matters in the demo: groups, starter categories and settings. */
  private async _runSetup(options: ISetupOptions, onProgress: (progress: ISetupProgress) => void, data: IDataContext, provisioner: MemoryProvisioner): Promise<ISetupResult> {
    const isNew = this._provisioner.state === 'missing';
    // As the real setup: groups and levels, then every list for its rights, its columns and its links to other lists.
    const steps = ['HD-Groups', 'HD-Levels', ...[1, 2, 3].flatMap(() => SCHEMA.map(({ name }) => name))];
    for (let index = 0; index < steps.length; index++) {
      if (index % 3 === 0) {
        await this._call(() => undefined);
      }
      onProgress({ percent: Math.round((index / steps.length) * 95), current: steps[index] });
    }
    const result = await MemoryProvisioner.prototype.run.call(provisioner, options, onProgress);
    if (options.requesters === 'everyone') {
      this._db.tables.people.filter(person => person.id !== GUEST_ID && !person.roles.includes('requester')).forEach(person => person.roles.unshift('requester'));
    }
    if (options.addStarterSettings) {
      await addStarterContent(data.reference, data.settings);
    }
    return { ...result, created: isNew ? [...ROLES.map(role => ROLE_GROUP[role]), ...Object.keys(LEVELS), ...SCHEMA.map(list => list.name)] : [] };
  }

  private async _call<T>(work: () => T | Promise<T>): Promise<T> {
    await new Promise(resolve => setTimeout(resolve, LATENCY[this._network]));
    if (this._network === 'failing') {
      throw new AppError('offline', 'The demo connection is set to broken.');
    }
    return work();
  }
}
