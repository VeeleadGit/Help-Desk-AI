import { PermissionKind } from '@pnp/sp/security';
import type { Role } from '../domain';
import { LIST, type ListName } from '../data/sharepoint/listNames';

export { ROLE_GROUP } from '../data/sharepoint/listNames';

/** Levels that Setup creates. None contains "Manage Lists": SharePoint's own Edit level does, and could switch "own items" off. */
export type LevelName =
  | 'Helpdesk Requester' | 'Helpdesk Add Only' | 'Helpdesk Staff' | 'Helpdesk Settings' | 'Helpdesk Log';

/** `Read` is SharePoint's own level, whatever its name is in the language of the site. */
export type Access = LevelName | 'Read';

const VIEW = [
  PermissionKind.ViewListItems, PermissionKind.OpenItems, PermissionKind.ViewFormPages, PermissionKind.Open, PermissionKind.ViewPages,
  PermissionKind.BrowseUserInfo, PermissionKind.UseClientIntegration, PermissionKind.UseRemoteAPIs
];
const VERSIONS = PermissionKind.ViewVersions;
const ADD = PermissionKind.AddListItems;
const EDIT = PermissionKind.EditListItems;
const DELETE = PermissionKind.DeleteListItems;
/** "Override List Behaviors": reads and changes the items of other people although the list shows only own items. */
const OVERRIDE = PermissionKind.CancelCheckout;

export const LEVELS: Record<LevelName, PermissionKind[]> = {
  'Helpdesk Requester': [...VIEW, ADD, EDIT],
  'Helpdesk Add Only': [...VIEW, ADD],
  // No right to delete: the app never deletes tickets, messages or notes, so nobody can remove them behind its back.
  'Helpdesk Staff': [...VIEW, VERSIONS, ADD, EDIT, OVERRIDE],
  'Helpdesk Settings': [...VIEW, VERSIONS, ADD, EDIT, DELETE, OVERRIDE],
  'Helpdesk Log': [...VIEW, VERSIONS, ADD, OVERRIDE]
};

const forStaff: Partial<Record<Role, Access>> = { agent: 'Helpdesk Staff', supervisor: 'Helpdesk Staff' };
const forSettings: Partial<Record<Role, Access>> = { requester: 'Read', agent: 'Read', supervisor: 'Helpdesk Settings' };

/** Architecture, section 10. A role that is missing has no access. Site owners always have full control. */
export const ACCESS: Record<ListName, Partial<Record<Role, Access>>> = {
  [LIST.tickets]: { requester: 'Helpdesk Requester', ...forStaff },
  [LIST.comments]: { requester: 'Helpdesk Add Only', ...forStaff },
  [LIST.notes]: forStaff,
  [LIST.links]: forStaff,
  [LIST.notifications]: { requester: 'Helpdesk Add Only', ...forStaff },
  [LIST.audit]: { requester: 'Helpdesk Add Only', agent: 'Helpdesk Log', supervisor: 'Helpdesk Log' },
  [LIST.aiLog]: { requester: 'Helpdesk Requester', agent: 'Helpdesk Requester', supervisor: 'Helpdesk Staff' },
  [LIST.userState]: { requester: 'Helpdesk Requester', agent: 'Helpdesk Requester', supervisor: 'Helpdesk Requester' },
  // Only site owners (the admins) change knowledge: the assistant answers from it, so its content must be trusted.
  [LIST.knowledge]: { requester: 'Read', agent: 'Read', supervisor: 'Read' },
  [LIST.archive]: { agent: 'Read', supervisor: 'Read' },
  [LIST.categories]: forSettings,
  [LIST.subCategories]: forSettings,
  [LIST.agents]: forSettings,
  [LIST.config]: forSettings,
  [LIST.aiConnection]: { requester: 'Read', agent: 'Read', supervisor: 'Read' },
  // Only site owners (the admins) see it. What every browser needs is copied to HD_AIConnection.
  [LIST.appSettings]: {},
  // The browser of the person who acts writes the flags of the e-mails that it sends.
  [LIST.emailLog]: { requester: 'Helpdesk Requester', agent: 'Helpdesk Requester', supervisor: 'Helpdesk Requester' },
  // Everybody adds own entries, with a picture. Only site owners see those of other people.
  [LIST.errorLog]: { requester: 'Helpdesk Requester', agent: 'Helpdesk Requester', supervisor: 'Helpdesk Requester' }
};

/** SharePoint's permission mask: two numbers of 32 bits. */
export function toMask(kinds: PermissionKind[]): { High: number; Low: number } {
  let low = 0;
  let high = 0;
  kinds.forEach(kind => {
    const bit = kind - 1;
     
    if (bit < 32) {
      low = (low | (1 << bit)) >>> 0;
    } else {
      high = (high | (1 << (bit - 32))) >>> 0;
    }
     
  });
  return { High: high, Low: low };
}
