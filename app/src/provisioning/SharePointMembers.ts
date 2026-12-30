import { AppError, type IPerson, type Role, ROLES } from '../domain';
import { guard } from '../data/sharepoint/errors';
import { isOwner } from '../data/sharepoint/IdentityStore';
import { ROLE_GROUP } from '../data/sharepoint/listNames';
import { SharePointReferenceStore } from '../data/sharepoint/ReferenceStore';
import type { SharePointSite } from '../data/sharepoint/SharePointSite';
import type { AccessGroup, IGroupMember, IMemberCandidate, IMembers } from './contracts';

/** SharePoint's numbers for kinds of principals: a person, and a security group (Microsoft 365 groups count as one). */
const PERSON = 1;
const SECURITY_GROUP = 4;
const FOUND = 8;

interface IUserRow {
  Id: number;
  Title: string;
  Email?: string;
  LoginName: string;
  PrincipalType: number;
}
interface IFound {
  Key?: string;
  DisplayText?: string;
  EntityType?: string;
  EntityData?: { Email?: string };
}

const toMember = ({ Id: id, Title: name, Email: email = '', LoginName: login, PrincipalType: type }: IUserRow): IGroupMember =>
  ({ id, name, email, kind: login.indexOf('spo-grid-all-users') >= 0 ? 'everyone' : type === PERSON ? 'person' : 'group' });

/** The three groups of the helpdesk and the owners of the site. */
export class SharePointMembers implements IMembers {
  public constructor(private readonly _site: SharePointSite) {}

  public list(): Promise<Record<AccessGroup, IGroupMember[]>> {
    return guard(async () => {
      const { siteGroups, associatedOwnerGroup } = this._site.web;
      const read = async (group: { users: typeof associatedOwnerGroup.users }): Promise<IGroupMember[]> =>
        ((await group.users.select('Id', 'Title', 'Email', 'LoginName', 'PrincipalType')()) as unknown as IUserRow[]).map(toMember)
          .sort((a, b) => a.name.localeCompare(b.name));
      const [admin, ...roles] = await Promise.all([read(associatedOwnerGroup), ...ROLES.map(role => read(siteGroups.getByName(ROLE_GROUP[role])))]);
      return ROLES.reduce((all, role, index) => ({ ...all, [role]: roles[index] }), { admin } as Record<AccessGroup, IGroupMember[]>);
    });
  }

  public search(text: string): Promise<IMemberCandidate[]> {
    return guard(async () => {
      if (text.trim().length < 2) {
        return [];
      }
      const found = await this._site.sp.profiles.clientPeoplePickerSearchUser({
        QueryString: text.trim(), MaximumEntitySuggestions: FOUND, AllowEmailAddresses: false, AllowMultipleEntities: false,
        AllUrlZones: false, PrincipalSource: 15, PrincipalType: PERSON + SECURITY_GROUP, SharePointGroupID: 0
      } as never) as unknown as IFound[];
      return found.filter(item => !!item.Key).map((item): IMemberCandidate => ({
        login: item.Key ?? '', name: item.DisplayText ?? '', email: item.EntityData?.Email ?? '',
        kind: item.EntityType === 'SecGroup' || item.EntityType === 'FormsRole' ? 'group' : 'person'
      }));
    });
  }

  public add(role: Role, candidate: IMemberCandidate): Promise<void> {
    return guard(async () => {
      await this._demandOwner();
      const person = await this._site.users.ensureLogin(candidate.login);
      await this._site.web.siteGroups.getByName(ROLE_GROUP[role]).users.add(candidate.login);
      if (role === 'agent' && candidate.kind === 'person') {
        await this._setAgent({ ...person, email: person.email || candidate.email }, true);
      }
    });
  }

  public remove(role: Role, member: IGroupMember): Promise<void> {
    return guard(async () => {
      await this._demandOwner();
      const { users } = this._site.web.siteGroups.getByName(ROLE_GROUP[role]);
      if (role === 'supervisor') {
        const rows = await this._site.web.siteGroups.getByName(ROLE_GROUP.supervisor).users.select('Id')() as unknown as { Id: number }[];
        if (rows.every(row => row.Id === member.id)) {
          throw new AppError('rule', 'The last supervisor cannot be removed.', { rule: 'lastSupervisor' });
        }
      }
      await users.removeById(member.id);
      if (role === 'agent' && member.kind === 'person') {
        await this._setAgent(member, false);
      }
    });
  }

  private async _demandOwner(): Promise<void> {
    if (!(await isOwner(this._site))) {
      throw new AppError('access_denied', 'Changing members needs full control on the site.');
    }
  }

  /** The list of agents decides who gets tickets. A former agent stays in it, because old tickets show the name. */
  private async _setAgent(person: IPerson, isActive: boolean): Promise<void> {
    const store = new SharePointReferenceStore(this._site);
    const known = (await store.listAgents()).find(agent => agent.person.id === person.id);
    if (known ? known.isActive !== isActive : isActive) {
      await store.saveAgent(known ? { ...known, isActive } : { id: 0, person, availability: 'Available', specializations: [], maxOpenTickets: 15, isActive });
    }
  }
}
