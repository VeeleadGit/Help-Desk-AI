import { configurationStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. Owner: spfx. */
export const configurationRoutes: IRoute[] = [
  {
    path: '/configuration', roles: ['supervisor'], title: () => configurationStrings.title,
    load: () => import(/* webpackChunkName: 'hd-configuration' */ './ConfigurationScreen')
  }
];
