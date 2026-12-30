import type { ICurrentUser, IPerson, ISiteTimeZone, Role } from '../../domain';
import { rolesFromRights } from '../../rules/access';
import { ianaTimeZone } from '../../rules/timeZones';
import type { IIdentityStore, ISiteInfo } from '../contracts';
import { guard } from './errors';
import { LIST } from './listNames';
import { hasRight, type IRights, RIGHT, type SharePointSite } from './SharePointSite';

/** Roles come from what the user may do in three lists, so members of an Entra group inside a group count too. */
export class SharePointIdentityStore implements IIdentityStore {
  public constructor(private readonly _site: SharePointSite, private readonly _pageUrl: string) {}

  public getCurrentUser(): Promise<ICurrentUser> {
    return guard(async () => {
      this._site.forgetLists();
      const [person, lists, isSiteOwner] = await Promise.all([this._site.getCurrentUser(), this._site.getLists(), isOwner(this._site)]);
      return {
        person,
        isSiteOwner,
        roles: rolesFromRights({
          canAddTickets: hasRight(lists[LIST.tickets]?.rights, RIGHT.addItems),
          canViewNotes: hasRight(lists[LIST.notes]?.rights, RIGHT.viewItems),
          canEditSettings: hasRight(lists[LIST.config]?.rights, RIGHT.editItems)
        })
      };
    });
  }

  public getSiteInfo(): Promise<ISiteInfo> {
    return guard(async () => {
      const [web, zone] = await Promise.all([
        this._site.web.select('Title')() as Promise<{ Title: string }>,
        this._site.web.regionalSettings.timeZone.select('Id', 'Description')() as unknown as Promise<{ Id: number; Description: string }>
      ]);
      // An empty ID makes the calendar use UTC, and the setup screen says so.
      const timeZone: ISiteTimeZone = { id: ianaTimeZone(zone.Id) ?? '', label: zone.Description };
      return { siteUrl: this._site.url, siteTitle: web.Title, timeZone, pageUrl: this._pageUrl };
    });
  }

  public searchPeople(text: string, top: number): Promise<IPerson[]> {
    return guard(async () => (text.trim().length < 2 ? [] : (await this._site.users.search(text, top))
      .map(({ id, name, email }) => ({ id, name, email }))));
  }

  public resolvePerson(email: string): Promise<IPerson | undefined> {
    return guard(() => this._site.users.ensureByEmail(email));
  }

  public listRoleMembers(role: Role): Promise<IPerson[]> {
    return guard(() => this._site.users.listRoleMembers(role));
  }
}

/** Full control: may create lists and change permissions on the data site. */
export async function isOwner(site: SharePointSite): Promise<boolean> {
  const { EffectiveBasePermissions: rights } = await site.web.select('EffectiveBasePermissions')() as unknown as { EffectiveBasePermissions: IRights };
  return hasRight(rights, RIGHT.manageWeb) && hasRight(rights, RIGHT.managePermissions) && hasRight(rights, RIGHT.manageLists);
}
