import type { Role } from './types';

/** Effective SharePoint permissions of the signed-in user on three lists. This includes Entra group members. */
export interface IListRights {
  canAddTickets: boolean;
  canViewNotes: boolean;
  canEditSettings: boolean;
}

/** Roles in the order of the dashboard switch; an empty list means "no access". */
export function rolesFromRights(rights: IListRights): Role[] {
  const roles: Role[] = [];
  if (rights.canAddTickets) {
    roles.push('requester');
  }
  if (rights.canViewNotes) {
    roles.push('agent');
  }
  if (rights.canEditSettings) {
    roles.push('supervisor');
  }
  return roles;
}

/** The last dashboard if the user still has that role, otherwise the highest role. */
export function startRole(roles: Role[], lastRole?: Role): Role | undefined {
  return lastRole && roles.indexOf(lastRole) >= 0 ? lastRole : roles[roles.length - 1];
}
