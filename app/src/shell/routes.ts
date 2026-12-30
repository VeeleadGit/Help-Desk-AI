import { adminRoutes } from '../features/admin/routes';
import { agentRoutes } from '../features/agent/routes';
import { aiAdminRoutes } from '../features/aiAdmin/routes';
import { configurationRoutes } from '../features/configuration/routes';
import { knowledgeReaderRoutes } from '../features/knowledgeReader/routes';
import { notificationRoutes } from '../features/notifications/routes';
import { requesterRoutes } from '../features/requester/routes';
import { setupRoutes } from '../features/setup/routes';
import { supervisorRoutes } from '../features/supervisor/routes';
import { ticketDetailRoutes } from '../features/ticketDetail/routes';
import { ROLES } from '../domain';
import { shellStrings } from '../loc';
import type { IRoute } from './routing';

export const allRoutes: readonly IRoute[] = [
  ...requesterRoutes,
  ...agentRoutes,
  ...ticketDetailRoutes,
  ...supervisorRoutes,
  ...knowledgeReaderRoutes,
  ...notificationRoutes,
  ...configurationRoutes,
  ...aiAdminRoutes,
  ...setupRoutes,
  ...adminRoutes,
  { path: '/search', roles: ROLES, title: () => shellStrings.searchLabel, load: () => import(/* webpackChunkName: 'hd-search' */ './SearchScreen') },
  // Licences of included libraries ask for their text to travel with the product (marketplace check, MKT-5).
  { path: '/licences', roles: ROLES, title: () => shellStrings.licences, load: () => import(/* webpackChunkName: 'hd-licences' */ './LicencesScreen') }
];
