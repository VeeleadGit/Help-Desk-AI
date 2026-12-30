import { adminStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens for the owners of the site, who work with the rights of a supervisor. Others get no menu entry and no page. */
export const adminRoutes: IRoute[] = [
  {
    path: '/admin', roles: ['supervisor'], title: () => adminStrings.overviewTitle, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-setup' */ './OverviewScreen')
  },
  {
    path: '/people', roles: ['supervisor'], title: () => adminStrings.peopleTitle, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-setup' */ './PeopleScreen')
  },
  {
    path: '/knowledge-sources', roles: ['supervisor'], title: () => adminStrings.sourcesTitle, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-setup' */ './KnowledgeSourcesScreen')
  },
  {
    path: '/errors', roles: ['supervisor'], title: () => adminStrings.errorsTitle, isVisible: ({ isSiteOwner }) => isSiteOwner,
    load: () => import(/* webpackChunkName: 'hd-setup' */ './ErrorLogScreen')
  }
];
