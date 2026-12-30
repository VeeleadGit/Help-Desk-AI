import { setupStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. Owner: spfx. Only for supervisors who are also site owners: others get no menu entry and no page. */
export const setupRoutes: IRoute[] = [
  {
    path: '/setup', roles: ['supervisor'], title: () => setupStrings.title, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-setup' */ './HealthScreen')
  }
];
