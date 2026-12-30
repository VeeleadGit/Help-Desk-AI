import type { Role } from '../../domain';
import { supervisorStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

const roles: readonly Role[] = ['supervisor'];

/** Screens of this area. Owner: fe2. */
export const supervisorRoutes: IRoute[] = [
  {
    path: '/dashboard', roles, title: () => supervisorStrings.dashboardTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './TodayScreen')
  },
  {
    path: '/performance', roles, title: () => supervisorStrings.analyticsTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './ReportsScreen')
  },
  {
    path: '/due-dates', roles, title: () => supervisorStrings.dueDatesTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './DueDatesScreen')
  },
  {
    path: '/analytics', roles, title: () => supervisorStrings.analyticsTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './ReportsScreen')
  },
  {
    path: '/reports', roles, title: () => supervisorStrings.reportsTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './AgentReportScreen')
  },
  {
    path: '/audit', roles, title: () => supervisorStrings.auditTitle,
    load: () => import(/* webpackChunkName: 'hd-supervisor' */ './AuditScreen')
  }
];
