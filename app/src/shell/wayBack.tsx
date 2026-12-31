import * as React from 'react';
import { requesterStrings, shellStrings, supervisorStrings, ticketDetailStrings } from '../loc';
import { type View, VIEW_HOME, ViewContext } from './menu';
import { type ILinkProps, RouteLink, useRouter } from './router';
import type { ILocation } from './routing';

const isTicket = (path: string): boolean => /^\/tickets\/\d+$/.test(path);

/** What the link to a page says. Nothing for a page that is no good place to return to, such as a form. */
function nameOf(path: string, view: View): string | undefined {
  if (path === VIEW_HOME[view]) {
    return supervisorStrings.backToToday;
  }
  if (isTicket(path)) {
    return shellStrings.backToTicket;
  }
  switch (path) {
    case '/tickets': return view === 'requester' ? requesterStrings.backToTickets : ticketDetailStrings.backToTickets;
    case '/search': return shellStrings.backToSearch;
    case '/notifications': return shellStrings.backToNotifications;
    case '/due-dates': return shellStrings.backToDueDates;
    case '/analytics':
    case '/performance': return supervisorStrings.backToReports;
    case '/reports': return view === 'agent' ? supervisorStrings.backToReports : shellStrings.backToAgentReport;
    case '/audit': return ticketDetailStrings.backToAudit;
    case '/configuration': return supervisorStrings.backToConfiguration;
    default: return undefined;
  }
}

/** Link to the page the user came from, with its filters. `usual` is for a page that was opened by its address. */
export const WayBack: React.FC<{ usual: Pick<ILinkProps, 'to' | 'query'> }> = ({ usual }) => {
  const { trail } = useRouter();
  const view = React.useContext(ViewContext);
  // A requester changes between tickets in the list beside them. The way back then leads out of the tickets.
  const last: ILocation | undefined = trail.filter(({ path }) => view !== 'requester' || !isTicket(path)).pop();
  const text = last && nameOf(last.path, view);
  return last && text ? <RouteLink isBack to={last.path} query={last.query}>{text}</RouteLink>
    : <RouteLink isBack to={usual.to} query={usual.query}>{nameOf(usual.to, view)}</RouteLink>;
};

/** Pages that are opened from everywhere. All other pages without a way back of their own are entries of the menu. */
const OPENED_FROM_EVERYWHERE = ['/search', '/notifications'];

/** The way back of a page that brings none. The start page of a role needs none. */
export function usualWayBack(path: string, view: View): React.ReactNode {
  const home = VIEW_HOME[view];
  return path === home ? undefined
    : OPENED_FROM_EVERYWHERE.indexOf(path) >= 0 ? <WayBack usual={{ to: home }} /> : <RouteLink isBack to={home}>{supervisorStrings.backToToday}</RouteLink>;
}
