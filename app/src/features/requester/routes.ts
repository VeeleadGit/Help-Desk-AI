import { requesterStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** Screens of this area. Owner: jr. */
export const requesterRoutes: IRoute[] = [
  {
    path: '/home', roles: ['requester'], title: () => requesterStrings.homeTitle,
    load: () => import(/* webpackChunkName: 'hd-requester' */ './HomeScreen')
  },
  {
    path: '/tickets', roles: ['requester'], title: () => requesterStrings.myTickets,
    load: () => import(/* webpackChunkName: 'hd-requester' */ './MyTicketsScreen')
  },
  {
    path: '/tickets/new', roles: ['requester'], title: () => requesterStrings.newTitle,
    load: () => import(/* webpackChunkName: 'hd-requester' */ './NewTicketScreen')
  },
  {
    path: '/tickets/:id', roles: ['requester'], title: () => requesterStrings.myTickets,
    load: () => import(/* webpackChunkName: 'hd-requester' */ './RequesterTicketScreen')
  }
];
