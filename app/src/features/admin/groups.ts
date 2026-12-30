import type { TileTone } from '../../components';
import type { AccessGroup } from '../../provisioning/contracts';

export const GROUPS: readonly AccessGroup[] = ['admin', 'supervisor', 'agent', 'requester'];
/** Picture and colour of each role, the same on every page for site owners. */
export const GROUP_LOOKS: Record<AccessGroup, readonly [string, TileTone]> = {
  admin: ['Shield', 'danger'], supervisor: ['FavoriteStar', 'warning'], agent: ['Headset', 'marker'], requester: ['People', 'info']
};
