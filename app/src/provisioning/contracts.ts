import type { ErrorCode, IPerson, Role } from '../domain';
import type { SetupState } from '../services/contracts';

/**
 * Setup of the data site. Owner: spfx, who may extend this file.
 * The shell calls `getState` before it asks for the user's roles, so it must work when no list exists.
 */
export interface IProvisioner {
  getState(): Promise<SetupState>;
  /** Full control on the data site. */
  canRun(): Promise<boolean>;
  /** Names every missing or changed part without changing anything. */
  check(): Promise<ISetupFinding[]>;
  /** Creates missing parts, repairs permissions and writes the schema version. Safe to repeat; never deletes data. */
  run(options: ISetupOptions, onProgress: (progress: ISetupProgress) => void): Promise<ISetupResult>;
  /** Adds people to the groups of a finished setup, and agents to the list of agents. Nobody is removed. */
  addPeople(people: ISetupPeople): Promise<void>;
  readonly members: IMembers;
}

/** Admins are the owners of the site. Their group belongs to SharePoint, so the app shows it and never changes it. */
export type AccessGroup = Role | 'admin';

/** Who is in the SharePoint groups of the helpdesk. Only site owners can change them. */
export interface IMembers {
  list(): Promise<Record<AccessGroup, IGroupMember[]>>;
  /** People and security groups of the organisation. */
  search(text: string): Promise<IMemberCandidate[]>;
  /** A person who becomes an agent is also added to the list of agents. */
  add(role: Role, candidate: IMemberCandidate): Promise<void>;
  /** An agent who is removed gets no new tickets; the open ones stay. The last supervisor stays. */
  remove(role: Role, member: IGroupMember): Promise<void>;
}
export interface IGroupMember {
  /** Number of the person or group on this site. */
  id: number;
  name: string;
  email: string;
  kind: 'person' | 'group' | 'everyone';
}
export interface IMemberCandidate {
  /** Name for signing in, as the directory gives it. */
  login: string;
  name: string;
  email: string;
  kind: 'person' | 'group';
}

export interface ISetupFinding {
  area: 'list' | 'column' | 'index' | 'group' | 'permission' | 'settings';
  /** Internal name of the list, column or group. */
  name: string;
  problem: 'missing' | 'different';
  /** Where it belongs, for example the list of a column. */
  parent?: string;
}

export interface ISetupPeople {
  /** `everyone`: all people in the organisation except guests. `named`: the group of requesters stays as it is. */
  requesters: 'everyone' | 'named';
  /** People who may create tickets, when not everybody may. */
  requesterPeople?: IPerson[];
  supervisors: IPerson[];
  agents: IPerson[];
}

export interface ISetupOptions extends ISetupPeople {
  /** Starter categories, due-date rules and message texts. Existing rows are never changed. */
  addStarterSettings: boolean;
}

export interface ISetupProgress {
  /** 0 to 100 */
  percent: number;
  /** Name of the list or step that is being worked on. */
  current: string;
}

export interface ISetupResult {
  created: string[];
  /** `code` tells the screen which advice fits; `message` is SharePoint's own text. */
  failed: { name: string; message: string; code?: ErrorCode }[];
}
