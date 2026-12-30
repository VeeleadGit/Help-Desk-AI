import type * as React from 'react';
import type { Role } from '../domain';

/**
 * One screen. An area lists its screens in `src/features/<area>/routes.ts`; the shell collects them. The menu is in `menu.ts`.
 *
 * Addresses look like `#/agent/tickets/12`: the first part is the active role, the rest is `path`.
 * Two areas may use the same `path` for different roles.
 */
export interface IRoute {
  /** `/tickets/:id`. Parts that start with a colon are parameters. */
  path: string;
  roles: readonly Role[];
  /** Read when shown, so that translations apply: `() => agentStrings.queueTitle`. */
  title: () => string;
  /** Extra condition on top of the role, for example "site owner". */
  isVisible?: (access: { isSiteOwner: boolean }) => boolean;
  /** Loaded when the screen is opened first, with a default export and a chunk name. Example: src/shell/routes.ts. */
  load: () => Promise<{ default: React.ComponentType }>;
}

export interface ILocation {
  role: Role;
  path: string;
  /** Text after `?`, for filters that survive a reload. */
  query: Record<string, string>;
}

export interface IMatch {
  route: IRoute;
  params: Record<string, string>;
}

/** Screen that opens first for each role. */
export const HOME_PATH: Record<Role, string> = { requester: '/home', agent: '/dashboard', supervisor: '/dashboard' };

export function parseHash(hash: string): Partial<ILocation> {
  const match = /^#?\/(requester|agent|supervisor)(\/[^?]*)?(?:\?(.*))?$/.exec(hash);
  if (!match) {
    return {};
  }
  const query: Record<string, string> = {};
  new URLSearchParams(match[3] ?? '').forEach((value, key) => {
    query[key] = value;
  });
  const role = match[1] as Role;
  const path = (match[2] ?? '').replace(/\/+$/, '');
  return { role, path: path || HOME_PATH[role], query };
}

export function buildHash(role: Role, path: string, query: Record<string, string | undefined> = {}): string {
  const search = new URLSearchParams();
  for (const key of Object.keys(query)) {
    const value = query[key];
    if (value !== undefined && value !== '') {
      search.set(key, value);
    }
  }
  const text = search.toString();
  return `#/${role}${path}${text ? `?${text}` : ''}`;
}

/** The address of a screen inside a page address. */
const LINK_PARAMETER = 'hdview';

/**
 * Address for e-mails. The screen stands in it twice: a sign-in in between can drop what follows `#`, but never a parameter.
 */
export function buildLink(pageUrl: string, role: Role, path: string): string {
  return `${pageUrl}${pageUrl.indexOf('?') < 0 ? '?' : '&'}${LINK_PARAMETER}=${encodeURIComponent(`/${role}${path}`)}${buildHash(role, path)}`;
}

/** The screen to open first: the hash, or the parameter of a link when the hash was lost. */
export function startHash({ hash, search }: Pick<Location, 'hash' | 'search'>): string {
  const linked = new URLSearchParams(search).get(LINK_PARAMETER);
  return !parseHash(hash).role && linked ? `#${linked}` : hash;
}

export function matchRoute(routes: readonly IRoute[], role: Role, path: string): IMatch | undefined {
  const parts = path.split('/').filter(Boolean);
  let best: IMatch | undefined;
  for (const route of routes) {
    if (route.roles.indexOf(role) < 0) {
      continue;
    }
    const pattern = route.path.split('/').filter(Boolean);
    if (pattern.length !== parts.length) {
      continue;
    }
    const params: Record<string, string> = {};
    let matches = true;
    for (let i = 0; i < pattern.length && matches; i++) {
      if (pattern[i].charAt(0) === ':') {
        try {
          params[pattern[i].slice(1)] = decodeURIComponent(parts[i]);
        } catch {
          matches = false;
        }
      } else {
        matches = pattern[i] === parts[i];
      }
    }
    // A fixed part ("/tickets/new") wins over a parameter ("/tickets/:id").
    if (matches && (!best || Object.keys(params).length < Object.keys(best.params).length)) {
      best = { route, params };
    }
  }
  return best;
}
