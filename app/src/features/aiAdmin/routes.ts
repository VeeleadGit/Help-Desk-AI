import { aiAdminStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. Owner: ai. Only for supervisors who are also site owners (FR-04): others get no menu entry and no page. */
export const aiAdminRoutes: IRoute[] = [
  {
    path: '/ai', roles: ['supervisor'], title: () => aiAdminStrings.title, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-ai-admin' */ './AiAdminScreen')
  }
];
