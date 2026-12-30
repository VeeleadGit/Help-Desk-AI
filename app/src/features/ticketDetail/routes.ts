import { ticketDetailStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Ticket detail for staff. The requester's page belongs to the requester area. Owner: fe1. */
export const ticketDetailRoutes: IRoute[] = [
  {
    path: '/tickets/:id', roles: ['agent', 'supervisor'], title: () => ticketDetailStrings.routeTitle,
    load: () => import(/* webpackChunkName: 'hd-ticket' */ './StaffTicketScreen')
  }
];
