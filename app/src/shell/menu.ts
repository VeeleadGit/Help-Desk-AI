import * as React from 'react';
import type { Role } from '../domain';
import { shellStrings as strings } from '../loc';

/** What a person sees: one menu for each role, and one for the owners of the site. An admin works with the rights of a supervisor. */
export type View = Role | 'admin';
/** The view that is open. A page of two views, such as the audit log, follows it. */
export const ViewContext = React.createContext<View>('requester');
export type CountName = 'myOpenRequests' | 'mine' | 'allOpen';

export interface IMenuItem {
  path: string;
  query?: Record<string, string>;
  /** Other addresses that belong to this entry. */
  also?: readonly string[];
  /** Fluent UI icon name. */
  icon: string;
  title: () => string;
  /** While no AI is available, for example before its setup or during a pause. */
  withoutAi?: { icon: string; title: () => string };
  count?: CountName;
}
export interface IMenuSection {
  key: string;
  title: () => string;
  items: readonly IMenuItem[];
}

export const MENUS: Record<View, readonly IMenuSection[]> = {
  requester: [
    {
      key: 'work', title: () => strings.sectionMyWork, items: [
        { path: '/home', icon: 'Assistant', title: () => strings.menuAssistant, withoutAi: { icon: 'Search', title: () => strings.menuSearch } },
        { path: '/tickets', icon: 'Ticket', title: () => strings.menuMyTickets, count: 'myOpenRequests' }
      ]
    }
  ],
  agent: [
    {
      key: 'work', title: () => strings.sectionMyWork, items: [
        { path: '/dashboard', icon: 'Dashboard', title: () => strings.menuToday, count: 'mine' },
        { path: '/tickets', icon: 'Ticket', title: () => strings.menuAllTickets },
        { path: '/reports', icon: 'BarChart4', title: () => strings.menuReports }
      ]
    }
  ],
  supervisor: [
    {
      key: 'work', title: () => strings.sectionMyWork, items: [
        { path: '/dashboard', also: ['/due-dates'], icon: 'Dashboard', title: () => strings.menuToday }
      ]
    },
    {
      key: 'team', title: () => strings.sectionTeam, items: [
        { path: '/tickets', icon: 'Ticket', title: () => strings.menuAllTickets, count: 'allOpen' },
        { path: '/analytics', also: ['/performance', '/reports'], icon: 'BarChart4', title: () => strings.menuReports },
        { path: '/configuration', also: ['/audit'], icon: 'Settings', title: () => strings.menuTicketRules }
      ]
    }
  ],
  admin: [
    {
      key: 'work', title: () => strings.sectionMyWork, items: [{ path: '/admin', icon: 'Dashboard', title: () => strings.menuToday }]
    },
    {
      key: 'setup', title: () => strings.sectionSetUp, items: [
        { path: '/people', icon: 'People', title: () => strings.menuPeople },
        { path: '/knowledge-sources', icon: 'Library', title: () => strings.menuSources },
        { path: '/ai', icon: 'Assistant', title: () => strings.menuAssistant },
        { path: '/configuration', query: { tab: 'branding' }, icon: 'Color', title: () => strings.menuLook }
      ]
    },
    {
      key: 'system', title: () => strings.sectionSystem, items: [
        { path: '/setup', icon: 'Health', title: () => strings.menuCheck },
        { path: '/errors', icon: 'Warning', title: () => strings.menuErrors },
        { path: '/audit', icon: 'History', title: () => strings.menuHistory }
      ]
    }
  ]
};

export const VIEW_HOME: Record<View, string> = { requester: '/home', agent: '/dashboard', supervisor: '/dashboard', admin: '/admin' };

const itemsOf = (view: View): IMenuItem[] => MENUS[view].reduce<IMenuItem[]>((all, section) => [...all, ...section.items], []);
const isUnder = (path: string, { path: own, also = [] }: IMenuItem): boolean => [own, ...also].some(item => path === item || path.indexOf(`${item}/`) === 0);

/** The entry of the open page. An entry with a filter wins over the one without, but only while its filter is on. */
export function currentItem(view: View, path: string, query: Record<string, string>): IMenuItem | undefined {
  const items = itemsOf(view).filter(item => isUnder(query.from === FROM_AUDIT ? '/audit' : path, item));
  const matches = (item: IMenuItem): boolean => !!item.query && Object.keys(item.query).every(key => query[key] === item.query?.[key]);
  // The settings of the look are one tab of a page that belongs to both views.
  return items.find(matches) ?? items.find(item => !item.query) ?? (view === 'admin' ? items[0] : undefined);
}

/** In the address of a ticket that was opened from the audit log. */
export const FROM_AUDIT = 'audit';

/**
 * A link never leaves the view: a ticket opened from the admin dashboard is still shown there. Only the switch in the header
 * changes it, and a page that exists in the other view alone, such as the dashboard of the team or the system health.
 */
export function viewOf(role: Role, isAdmin: boolean, path: string, last: View): View {
  if (role !== 'supervisor' || !isAdmin) {
    return role;
  }
  if (path === VIEW_HOME.supervisor) {
    return 'supervisor';
  }
  const inAdmin = itemsOf('admin').some(item => isUnder(path, item));
  const inTeam = itemsOf('supervisor').some(item => isUnder(path, item));
  return last === 'admin' || (inAdmin && !inTeam) ? 'admin' : 'supervisor';
}
