import type { Role } from '../../domain';
import type { SetupState } from '../../services/contracts';
import type { IMembers, IProvisioner, ISetupFinding, ISetupOptions, ISetupPeople, ISetupProgress, ISetupResult } from '../../provisioning/contracts';
import { LEVELS, ROLE_GROUP } from '../../provisioning/permissions';
import { SCHEMA } from '../../provisioning/schema';
import type { MemoryDatabase } from './MemoryDatabase';
import { EVERYONE, MemoryMembers } from './MemoryMembers';

const ORDER: Role[] = ['requester', 'agent', 'supervisor'];

/** Setup for tests and the demo: the "lists" always exist, so only the state is remembered. */
export class MemoryProvisioner implements IProvisioner {
  public readonly members: IMembers;

  public constructor(private readonly _db: MemoryDatabase, public state: SetupState = 'ready') {
    this.members = new MemoryMembers(() => this._db);
  }

  public getState(): Promise<SetupState> {
    return Promise.resolve(this.state);
  }
  public canRun(): Promise<boolean> {
    return Promise.resolve(!!this._db.user.isSiteOwner);
  }
  public check(): Promise<ISetupFinding[]> {
    const isNew = this.state === 'missing';
    return Promise.resolve(this.state === 'ready' ? [] : [
      ...(isNew ? ORDER.map((role): ISetupFinding => ({ area: 'group', name: ROLE_GROUP[role], problem: 'missing' })) : []),
      ...(isNew ? Object.keys(LEVELS).map((name): ISetupFinding => ({ area: 'permission', name, problem: 'missing' })) : []),
      ...SCHEMA.filter(({ name }) => isNew || name === 'HD_Tickets').map((schema): ISetupFinding => ({ area: 'list', name: schema.name, problem: 'missing' }))
    ]);
  }
  public run(options: ISetupOptions, onProgress: (progress: ISetupProgress) => void): Promise<ISetupResult> {
    return this._db.call(() => {
      this._admit(options);
      onProgress({ percent: 100, current: 'HD_Tickets' });
      const created = this.state === 'ready' ? [] : ['HD_Tickets'];
      this.state = 'ready';
      return { created, failed: [] };
    });
  }
  public addPeople(people: ISetupPeople): Promise<void> {
    return this._db.call(() => {
      this._db.demand(!!this._db.user.isSiteOwner);
      this._admit(people);
    });
  }

  private _admit({ requesters, requesterPeople, agents, supervisors }: ISetupPeople): void {
    const { people, agents: roster } = this._db.tables;
    const grant = (email: string, role: Role): void => {
      const person = people.find(item => item.email === email);
      if (person && person.roles.indexOf(role) < 0) {
        // In the order of the product (rolesFromRights): the last role is the highest and decides the first screen.
        person.roles = ORDER.filter(item => item === role || person.roles.indexOf(item) >= 0);
      }
    };
    agents.forEach(person => {
      grant(person.email, 'agent');
      if (!roster.some(item => item.person.email === person.email)) {
        roster.push({
          id: this._db.nextId('agents', roster), person, availability: 'Available', specializations: [], maxOpenTickets: 15, isActive: true
        });
      }
    });
    [...supervisors, this._db.me].forEach(person => grant(person.email, 'supervisor'));
    requesterPeople?.forEach(person => grant(person.email, 'requester'));
    if (requesters === 'everyone') {
      people.forEach(person => grant(person.email, 'requester'));
      if (!this._db.groupMembers.some(item => item.kind === 'everyone')) {
        this._db.groupMembers.push({ role: 'requester', id: 8999, name: EVERYONE, kind: 'everyone' });
      }
    }
  }
}
