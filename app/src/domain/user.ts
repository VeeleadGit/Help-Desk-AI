import type { IPerson, IsoDate, Role } from './common';

export interface ICurrentUser {
  person: IPerson;
  /** Empty = no access. A person can hold several roles. */
  roles: Role[];
  /** Full control on the data site: may run Setup. */
  isSiteOwner: boolean;
}

/** Rows of HD_UserState: private to the user. */
export interface IUserStateMap {
  pins: Partial<Record<Role, number[]>>;
  /** `lastReadAt` per role: reading everything as requester must not hide work of the supervisor. */
  bell: { lastReadAt?: Partial<Record<Role, IsoDate>>; readIds: string[] };
  view: { lastRole?: Role };
}
export type UserStateKey = keyof IUserStateMap;
