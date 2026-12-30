import { AppError, type Role, ROLES } from '../../domain';
import type { AccessGroup, IGroupMember, IMemberCandidate, IMembers } from '../../provisioning/contracts';
import type { MemoryDatabase } from './MemoryDatabase';

/** Security groups of the pretended organisation. */
const GROUPS = ['All Company', 'IT Department', 'Service Desk Night Shift'];
export const EVERYONE = 'Everyone except external users';

/** The role groups for tests and the demo. A person's roles are kept with the person. */
export class MemoryMembers implements IMembers {
  public constructor(private readonly _getDb: () => MemoryDatabase) {}

  public list(): Promise<Record<AccessGroup, IGroupMember[]>> {
    const db = this._getDb();
    return db.call(() => {
      const of = (role: Role): IGroupMember[] => {
        const others = db.groupMembers.filter(item => item.role === role);
        // With "everybody" nobody has to be in the group alone.
        const people = others.some(item => item.kind === 'everyone') ? [] : db.tables.people.filter(person => person.roles.indexOf(role) >= 0);
        return [...others.map(({ id, name, kind }): IGroupMember => ({ id, name, kind, email: '' })), ...people.map(({ id, name, email }): IGroupMember => ({ id, name, email, kind: 'person' }))]
          .sort((a, b) => a.name.localeCompare(b.name));
      };
      const admin = db.tables.people.filter(person => person.isSiteOwner).map(({ id, name, email }): IGroupMember => ({ id, name, email, kind: 'person' }));
      return ROLES.reduce((all, role) => ({ ...all, [role]: of(role) }), { admin } as Record<AccessGroup, IGroupMember[]>);
    });
  }

  public search(text: string): Promise<IMemberCandidate[]> {
    const db = this._getDb();
    const wanted = text.trim().toLowerCase();
    return db.call(() => (wanted.length < 2 ? [] : [
      ...db.tables.people.filter(({ name, email }) => `${name} ${email}`.toLowerCase().indexOf(wanted) >= 0).slice(0, 8)
        .map(({ name, email }): IMemberCandidate => ({ login: email, name, email, kind: 'person' })),
      ...GROUPS.filter(name => name.toLowerCase().indexOf(wanted) >= 0).map((name): IMemberCandidate => ({ login: name, name, email: '', kind: 'group' }))
    ]));
  }

  public add(role: Role, { login, name, email, kind }: IMemberCandidate): Promise<void> {
    const db = this._getDb();
    return db.call(() => {
      db.demand(!!db.user.isSiteOwner);
      if (kind === 'group') {
        if (!db.groupMembers.some(item => item.role === role && item.name === login)) {
          db.groupMembers.push({ role, id: 9000 + db.groupMembers.length, name, kind });
        }
        return;
      }
      const person = db.tables.people.find(item => item.email === email);
      if (person && person.roles.indexOf(role) < 0) {
        person.roles = ROLES.filter(item => item === role || person.roles.indexOf(item) >= 0);
      }
      if (person && role === 'agent') {
        const known = db.tables.agents.find(item => item.person.email === email);
        if (known) {
          known.isActive = true;
        } else {
          db.tables.agents.push({
            id: db.nextId('agents', db.tables.agents), person: { id: person.id, name: person.name, email }, availability: 'Available', specializations: [], maxOpenTickets: 15, isActive: true
          });
        }
      }
    });
  }

  public remove(role: Role, member: IGroupMember): Promise<void> {
    const db = this._getDb();
    return db.call(() => {
      db.demand(!!db.user.isSiteOwner);
      const people = db.tables.people.filter(person => person.roles.indexOf(role) >= 0);
      if (role === 'supervisor' && people.every(person => person.id === member.id) && !db.groupMembers.some(item => item.role === role)) {
        throw new AppError('rule', 'The last supervisor cannot be removed.', { rule: 'lastSupervisor' });
      }
      if (member.kind !== 'person') {
        db.groupMembers.splice(db.groupMembers.findIndex(item => item.role === role && item.id === member.id), 1);
        return;
      }
      const person = people.find(item => item.id === member.id);
      if (person) {
        person.roles = person.roles.filter(item => item !== role);
      }
      const agent = role === 'agent' ? db.tables.agents.find(item => item.person.id === member.id) : undefined;
      if (agent) {
        agent.isActive = false;
      }
    });
  }
}
