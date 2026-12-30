import type { IDataContext } from '../../app/src/data/contracts';
import { createMemoryData, EVERYONE, type ISeedDocument, type ISeedPerson, type MemoryDatabase, MemoryMembers, MemoryProvisioner } from '../../app/src/data/memory';
import type { FakeRelease } from '../../app/src/ai/fake/FakeRelease';
import { type IInspectedSite, type IKnowledgeSource, AppError, ROLES } from '../../app/src/domain';
import type { ISetupOptions, ISetupProgress, ISetupResult } from '../../app/src/provisioning/contracts';
import { SCHEMA } from '../../app/src/provisioning/schema';
import { LEVELS, ROLE_GROUP } from '../../app/src/provisioning/permissions';
import { addStarterContent } from '../../app/src/provisioning/starterContent';
import type { IAppParts } from '../../app/src/shell/context';
import { createAppParts } from '../../app/src/shell/createAppParts';
import type { IDemoOptions } from './options';
import { SampleAi } from './sampleAi';
import { createSeed, findSampleFile, siteOrigin, startTime } from './sampleData';

declare const DEMO_APP_VERSION: string;
const TENANT_ID = '00000000-0000-4000-8000-00000000d301';
/** As in the audit log of the sample. */
const AI_IN_USE_MS = 58 * 24 * 3600000;
/** The external auditor. */
const GUEST_ID = 61;
const LATENCY = { normal: 60, slow: 2000, failing: 200 };

/** Fictional sites, for the choice of knowledge sources. */
const siteOf = (number: number, path: string, title: string, libraries: [string, string, number][]): IInspectedSite => ({
  siteId: `${new URL(siteOrigin).hostname},${number}1111111-1111-4111-8111-111111111111,${number}2222222-2222-4222-8222-222222222222`, title, url: `${siteOrigin}/sites/${path}`,
  libraries: libraries.map(([name, folder, documents], index) => ({ id: `${number}${index}333333-3333-4333-8333-333333333333`, title: name, url: `${siteOrigin}/sites/${path}/${encodeURIComponent(folder)}`, documents }))
});
const OTHER_SITES: IInspectedSite[] = [
  siteOf(1, 'it-knowledge', 'IT Knowledge', [['How-to guides', 'Guides', 48], ['Known issues', 'KnownIssues', 23]]),
  siteOf(2, 'hr', 'Human Resources', [['Policies', 'Policies', 31], ['Documents', 'Shared Documents', 112]]),
  siteOf(3, 'security', 'Information Security', [['Documents', 'Shared Documents', 17]])
];
const SOURCES: IKnowledgeSource[] = [[OTHER_SITES[0], 0], [OTHER_SITES[1], 0]].map(([site, index]) => {
  const { siteId, title, url, libraries } = site as IInspectedSite;
  const library = libraries[index as number];
  return { siteId, siteTitle: title, siteUrl: url, libraryId: library.id, libraryTitle: library.title, libraryUrl: library.url, addedBy: 'Nadia Kowalczyk', addedAt: '2026-11-02T09:00:00.000Z' };
});
/** What the assistant finds in the knowledge sources. */
const OTHER_DOCUMENTS: ISeedDocument[] = ([
  [0, 'Connect a second monitor', '<h1>Connect a second monitor</h1><h2>Cable and display settings</h2><p>Connect the monitor to the docking station with a DisplayPort or HDMI cable. Press Windows + P and choose Extend. If the monitor stays black, choose the correct input on the monitor and restart the docking station.</p>'],
  [0, 'Set up a new mobile phone', '<h1>Set up a new mobile phone</h1><p>Install the Microsoft Authenticator app and Outlook from the app store. Sign in with your work account and approve the request on your old phone. Without the old phone, create a ticket in the category Accounts.</p>'],
  [1, 'Remote work policy', '<h1>Remote work policy</h1><p>Employees may work remotely up to three days a week. Your manager approves the days in advance. Equipment for the home office is ordered with a ticket.</p>']
] as [number, string, string][]).map(([index, title, content]) => ({
  title, kind: 'html', content, siteUrl: SOURCES[index].siteUrl, url: `${SOURCES[index].libraryUrl}/${encodeURIComponent(title)}.html`, modifiedAt: '2026-11-20T09:00:00.000Z'
}));

/** All people of the demo work on the same lists: what an employee sends, the agent finds in the queue. */
export class DemoWorld {
  public readonly people: ISeedPerson[];
  private readonly _db: MemoryDatabase;
  private readonly _data: IDataContext;
  private readonly _provisioner: MemoryProvisioner;
  private readonly _isConnected: boolean;
  private _ai: SampleAi | undefined;
  private readonly _openedAt = Date.now();
  private _skipped = 0;
  private _network: IDemoOptions['network'] = 'normal';

  public constructor({ site, ai }: Pick<IDemoOptions, 'site' | 'ai'>, private readonly _release: FakeRelease) {
    const isInUse = site === 'ready';
    const full = createSeed();
    const isConnected = isInUse && ai === 'connected';
    const people = full.people ?? [];
    full.otherSites = OTHER_SITES;
    full.otherDocuments = OTHER_DOCUMENTS;
    full.aiConnection = { ...full.aiConnection, sources: SOURCES };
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
    this._isConnected = isConnected;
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

  /** Call before `signIn`. A second call changes nothing. */
  public async prepare(): Promise<void> {
    if (this._ai) {
      return;
    }
    const target = await this._data.aiConnection.getTarget();
    this._ai = new SampleAi({ ...target, tenantId: TENANT_ID, sharePointOrigin: siteOrigin }, this.now);
    if (this._isConnected) {
      Object.assign(this._db.tables.aiConnection, this._ai.connect(new Date(startTime - AI_IN_USE_MS).toISOString()));
    }
  }

  /** The app for one person, as in a browser of his or her own. */
  /** As in SharePoint: whoever has the rights of a role also has those of the roles below it. */
  public addLowerRoles(personId: number): void {
    const person = this._db.tables.people.find(({ id }) => id === personId);
    if (person) {
      const order = ['requester', 'agent', 'supervisor'] as const;
      const highest = Math.max(-1, ...person.roles.map(role => order.indexOf(role)));
      person.roles = order.slice(0, highest + 1);
    }
  }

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
    if (!this._ai) {
      throw new Error('Call prepare() first.');
    }
    const ai = this._ai.signIn({ db, knowledge: data.knowledge }, this._release.fetch);
    return createAppParts({
      data,
      provisioner,
      now: this.now,
      aiRelease: this._release.source,
      host: {
        appVersion: DEMO_APP_VERSION, tenantId: TENANT_ID, sharePointOrigin: siteOrigin, pageUrl: db.tables.site.pageUrl ?? '', cultureName: 'en-us', openedIn: 'demo',
        getAccessToken: (resource, claims) => this._call(() => ai.getAccessToken(resource, claims)),
        fetch: (url, init) => this._call(() => ai.fetch(url, init))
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
