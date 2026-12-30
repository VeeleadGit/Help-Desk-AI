import { spfi, type SPFI } from '@pnp/sp';
import '@pnp/sp/attachments';
import '@pnp/sp/fields';
import '@pnp/sp/files';
import '@pnp/sp/folders';
import '@pnp/sp/items';
import '@pnp/sp/lists';
import type { IList } from '@pnp/sp/lists';
import '@pnp/sp/profiles';
import '@pnp/sp/regional-settings';
import '@pnp/sp/search';
import '@pnp/sp/security';
import '@pnp/sp/site-groups/web';
import '@pnp/sp/site-users/web';
import '@pnp/sp/sites';
import type { TimelinePipe } from '@pnp/core';
import '@pnp/sp/webs';
import type { IWeb } from '@pnp/sp/webs';
import { AppError, type IPerson, type Role } from '../../domain';
import { guard, orUndefined } from './errors';
import { LIST, type ListName, ROLE_GROUP } from './listNames';

/**
 * Reads never come from the browser's cache. A list keeps its version mark when its permissions change, so SharePoint answers
 * "not modified" and the browser would hand out the state from before the change.
 */
function alwaysFresh(): TimelinePipe {
  return ((instance: { on: { pre: (work: (url: string, init: RequestInit, result: unknown) => Promise<[string, RequestInit, unknown]>) => void } }) => {
    instance.on.pre(async (url, init, result) => [url, { ...init, cache: 'no-store' }, result]);
    return instance;
  }) as unknown as TimelinePipe;
}

/** Bits of SharePoint's permission mask that the app asks about. `high` marks the upper 32 bits. */
export const RIGHT = {
  viewItems: { bit: 0x1 },
  addItems: { bit: 0x2 },
  editItems: { bit: 0x4 },
  approveItems: { bit: 0x10 },
  overrideListBehaviors: { bit: 0x100 },
  manageLists: { bit: 0x800 },
  managePermissions: { bit: 0x2000000 },
  manageWeb: { bit: 0x40000000 }
} as const;

export interface IRights {
  High: string | number;
  Low: string | number;
}

export function hasRight(rights: IRights | undefined, right: (typeof RIGHT)[keyof typeof RIGHT]): boolean {
   
  return !!rights && (Number(rights.Low) & right.bit) !== 0;
}

export interface IListInfo {
  id: string;
  title: string;
  description: string;
  itemCount: number;
  /** Server-relative address of the list folder. */
  path: string;
  rights: IRights;
}

interface IListRow {
  Id: string;
  Title: string;
  Description?: string;
  ItemCount: number;
  EffectiveBasePermissions: IRights;
  RootFolder: { ServerRelativeUrl: string };
}

/**
 * The data site: one PnPjs connection, the lists that the current user can see, and the users of the site.
 * SharePoint leaves lists out that the user may not open, so a missing list means "no access" to the stores.
 */
export class SharePointSite {
  public readonly sp: SPFI;
  /** Without a slash at the end. */
  public readonly url: string;
  public readonly origin: string;
  /** Server-relative address, without a slash at the end. */
  public readonly path: string;
  public readonly users: UserDirectory;
  private _currentUser: Promise<IPerson> | undefined;
  private _lists: Promise<Partial<Record<ListName, IListInfo>>> | undefined;

  public constructor(siteUrl: string, ...behaviors: TimelinePipe[]) {
    this.url = siteUrl.replace(/\/+$/, '');
    const { origin, pathname } = new URL(this.url);
    this.origin = origin;
    this.path = decodeURIComponent(pathname).replace(/\/+$/, '');
    this.sp = spfi(this.url).using(...behaviors, alwaysFresh());
    this.users = new UserDirectory(this);
  }

  public get web(): IWeb {
    return this.sp.web;
  }

  /** Lists of the product that the current user can see. Kept until `forgetLists`. */
  public getLists(): Promise<Partial<Record<ListName, IListInfo>>> {
    const lists = this._lists ?? guard(() => this._loadLists());
    this._lists = lists;
    lists.catch(() => {
      if (this._lists === lists) {
        this._lists = undefined;
      }
    });
    return lists;
  }

  /** The signed-in person on this site. The same for the whole visit. */
  public getCurrentUser(): Promise<IPerson> {
    const user = this._currentUser ?? guard(() => this._loadCurrentUser());
    this._currentUser = user;
    user.catch(() => { this._currentUser = undefined; });
    return user;
  }

  public async getCurrentUserId(): Promise<number> {
    return (await this.getCurrentUser()).id;
  }

  public forgetLists(): void {
    this._lists = undefined;
  }

  public async getListInfo(name: ListName): Promise<IListInfo> {
    const info = (await this.getLists())[name];
    if (!info) {
      throw new AppError('access_denied', `The list ${name} is missing, or the user has no access to it.`);
    }
    return info;
  }

  public async getList(name: ListName): Promise<IList> {
    return this.web.lists.getById((await this.getListInfo(name)).id);
  }

  /** `/sites/x/a b.docx` as an address that can be opened. */
  public toUrl(serverRelativePath: string): string {
    return this.origin + serverRelativePath.split('/').map(encodeURIComponent).join('/');
  }

  /** The reverse of `toUrl`. Refuses other hosts: the user's session must not be used for a foreign address. */
  public toPath(url: string): string {
    const parsed = new URL(url, this.origin);
    if (parsed.origin !== this.origin) {
      throw new AppError('validation', 'The file is not on this SharePoint.');
    }
    return decodeURIComponent(parsed.pathname);
  }

  private async _loadCurrentUser(): Promise<IPerson> {
    const user = await this.web.currentUser.select('Id', 'Title', 'Email', 'LoginName', 'UserPrincipalName')() as unknown as
      { Id: number; Title: string; Email?: string; LoginName: string; UserPrincipalName?: string };
    // Accounts without a mailbox have no e-mail address; their sign-in name works as one inside the product.
    return { id: user.Id, name: user.Title, email: user.Email || user.UserPrincipalName || user.LoginName.split('|').pop() || '' };
  }

  private async _loadLists(): Promise<Partial<Record<ListName, IListInfo>>> {
    const rows = (await this.web.lists
      .select('Id', 'Title', 'Description', 'ItemCount', 'EffectiveBasePermissions', 'RootFolder/ServerRelativeUrl')
      .expand('RootFolder')
      .filter('BaseTemplate eq 100 or BaseTemplate eq 101')
      .top(1000)()) as unknown as IListRow[];
    const result: Partial<Record<ListName, IListInfo>> = {};
    for (const name of Object.values(LIST)) {
      const path = `${this.path}/`.toLowerCase();
      const ends = [`${path}lists/${name.toLowerCase()}`, `${path}${name.toLowerCase()}`];
      // The address never changes; the title can be changed by a site owner.
      const row = rows.find(item => ends.indexOf(item.RootFolder.ServerRelativeUrl.toLowerCase()) >= 0);
      if (row) {
        result[name] = {
          id: row.Id, title: row.Title, description: row.Description ?? '', itemCount: row.ItemCount,
          path: row.RootFolder.ServerRelativeUrl, rights: row.EffectiveBasePermissions
        };
      }
    }
    return result;
  }
}

export interface IPickedPerson extends IPerson {
  loginName: string;
}

interface IPickerEntity {
  Key: string;
  DisplayText?: string;
  IsResolved?: boolean;
  EntityType?: string;
  EntityData?: { Email?: string; PrincipalType?: string };
}

/** People of the data site. SharePoint stores a person as the number that he or she has on this site. */
export class UserDirectory {
  private readonly _byEmail: Record<string, Promise<IPerson | undefined>> = {};

  public constructor(private readonly _site: SharePointSite) {}

  /** Somebody the site knows already. */
  public findByEmail(email: string): Promise<IPerson | undefined> {
    const key = email.trim().toLowerCase();
    if (!key) {
      return Promise.resolve(undefined);
    }
    const known = this._byEmail[key] ?? this._load(key);
    this._byEmail[key] = known;
    // Neither a failure nor "unknown" is kept: the person may be added a moment later.
    const forget = (): void => { delete this._byEmail[key]; };
    known.then(person => { if (!person) { forget(); } }, forget);
    return known;
  }

  /** Adds the person to the site when needed. `undefined` when the organisation has no such person. */
  public async ensureByEmail(email: string): Promise<IPerson | undefined> {
    const known = await this.findByEmail(email);
    if (known) {
      return known;
    }
    const entity = (await this._site.sp.profiles.clientPeoplePickerResolveUser({
      QueryString: email.trim(), MaximumEntitySuggestions: 1, AllowEmailAddresses: false, AllowMultipleEntities: false,
      AllUrlZones: false, PrincipalSource: 15, PrincipalType: 1, SharePointGroupID: 0
    } as never)) as unknown as IPickerEntity | undefined;
    if (!entity?.IsResolved || !entity.Key) {
      return undefined;
    }
    const added = await this.ensureLogin(entity.Key);
    return added.email ? added : { ...added, email: email.trim() };
  }

  public async ensureLogin(loginName: string): Promise<IPerson> {
    const user = await this._site.web.ensureUser(loginName) as unknown as { Id: number; Title: string; Email?: string };
    return { id: user.Id, name: user.Title, email: user.Email ?? '' };
  }

  /** The number to store in a person column. People from the people picker come without one. */
  public async idOf(person: IPerson): Promise<number> {
    if (person.id > 0) {
      return person.id;
    }
    const found = await this.ensureByEmail(person.email);
    if (!found) {
      throw new AppError('validation', 'The person was not found in the organisation.', { rule: 'person' });
    }
    return found.id;
  }

  public async search(text: string, top: number): Promise<IPickedPerson[]> {
    const entities = (await this._site.sp.profiles.clientPeoplePickerSearchUser({
      QueryString: text.trim(), MaximumEntitySuggestions: top, AllowEmailAddresses: false, AllowMultipleEntities: false,
      AllUrlZones: false, PrincipalSource: 15, PrincipalType: 1, SharePointGroupID: 0
    } as never)) as unknown as IPickerEntity[];
    return entities
      .filter(entity => !!entity.EntityData?.Email)
      .map(entity => ({
        id: 0, name: entity.DisplayText ?? entity.EntityData?.Email ?? '', email: entity.EntityData?.Email ?? '', loginName: entity.Key
      }));
  }

  /** Direct members of the group of a role. Members of an Entra group inside it cannot be listed without a directory permission. */
  public async listRoleMembers(role: Role): Promise<IPerson[]> {
    const users = await this._site.web.siteGroups.getByName(ROLE_GROUP[role]).users
      .select('Id', 'Title', 'Email', 'PrincipalType')() as unknown as { Id: number; Title: string; Email?: string; PrincipalType: number }[];
    // 1 = one person; security groups have other numbers.
    return users.filter(user => user.PrincipalType === 1 && user.Email).map(user => ({ id: user.Id, name: user.Title, email: user.Email ?? '' }));
  }

  /** Listed as an agent, or a direct member of one of the two staff groups. */
  public async isStaff(userId: number): Promise<boolean> {
    const list = await this._site.getList(LIST.agents);
    const rows = await list.items.select('Id').filter(`AgentId eq ${userId}`).top(1)();
    if (rows.length > 0) {
      return true;
    }
    const members = await Promise.all([this.listRoleMembers('agent'), this.listRoleMembers('supervisor')]);
    return members.flat().some(person => person.id === userId);
  }

  private async _load(email: string): Promise<IPerson | undefined> {
    // PnPjs puts the address into the request as it is, so special characters are prepared here.
    const safe = encodeURIComponent(email.replace(/'/g, "''"));
    const user = await orUndefined(this._site.web.siteUsers.getByEmail(safe)()) as { Id: number; Title: string; Email: string } | undefined;
    return user && { id: user.Id, name: user.Title, email: user.Email };
  }
}
