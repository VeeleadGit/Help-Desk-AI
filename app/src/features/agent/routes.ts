import { agentStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. The ticket lists serve supervisors too. Only employees create tickets. Owner: fe1. */
export const agentRoutes: IRoute[] = [
  {
    path: '/dashboard', roles: ['agent'], title: () => agentStrings.dashboardTitle,
    load: () => import(/* webpackChunkName: 'hd-agent-dashboard' */ './DashboardScreen')
  },
  {
    path: '/tickets', roles: ['agent', 'supervisor'], title: () => agentStrings.queueTitle,
    load: () => import(/* webpackChunkName: 'hd-queue' */ './QueueScreen')
  },
  {
    path: '/reports', roles: ['agent'], title: () => agentStrings.reportsTitle,
    load: () => import(/* webpackChunkName: 'hd-agent-reports' */ './ReportsScreen')
  }
];
