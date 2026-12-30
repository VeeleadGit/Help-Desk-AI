import { ROLES } from '../../domain';
import { notificationStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. Owner: tl. */
export const notificationRoutes: IRoute[] = [
  { path: '/notifications', roles: ROLES, title: () => notificationStrings.title, load: () => import(/* webpackChunkName: 'hd-notifications' */ './NotificationsScreen') }
];
