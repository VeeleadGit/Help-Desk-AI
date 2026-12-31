import * as React from 'react';
import { ROLES, type Role } from '../domain';
import { buildHash, HOME_PATH, type ILocation, parseHash, startHash } from './routing';

export interface INavigateOptions {
  role?: Role;
  query?: Record<string, string | undefined>;
  /** Changes the address without a new entry in the browser history. For filters. */
  replace?: boolean;
  /** Leaves even when a form has unsaved changes. For use after saving. */
  force?: boolean;
  /** Returns to a page of the trail, which ends there again. */
  isBack?: boolean;
}

export interface IRouter {
  location: ILocation;
  /** Parameters of the open screen, for example `{ id: '12' }`. */
  params: Record<string, string>;
  /** The pages before the open one, the latest last. Empty after a change of the role. */
  trail: readonly ILocation[];
  navigate: (path: string, options?: INavigateOptions) => void;
  /** Address for a link, relative to the page. */
  href: (path: string, options?: Pick<INavigateOptions, 'role' | 'query'>) => string;
  goBack: () => void;
  /** Used by `useUnsavedChanges`. */
  setBlocker: (blocker: object, isBlocking: boolean) => void;
}

const RouterContext = React.createContext<IRouter | undefined>(undefined);

export interface IRouterProviderProps {
  roles: readonly Role[];
  initialRole: Role;
  /** Asks the user before unsaved changes are lost. */
  confirmLeave: () => Promise<boolean>;
  children?: React.ReactNode;
}

function resolve(hash: string, roles: readonly Role[], fallbackRole: Role): ILocation {
  const parsed = parseHash(hash);
  if (parsed.role && roles.indexOf(parsed.role) >= 0 && parsed.path) {
    return { role: parsed.role, path: parsed.path, query: parsed.query ?? {} };
  }
  if (parsed.role && parsed.path && ROLES.indexOf(parsed.role) >= 0) {
    // A link made for another role: open the same screen in the user's own role; unknown screens show "not found".
    return { role: fallbackRole, path: parsed.path, query: parsed.query ?? {} };
  }
  return { role: fallbackRole, path: HOME_PATH[fallbackRole], query: {} };
}

const MAX_TRAIL = 20;
const isSamePage = (a: ILocation, b: ILocation): boolean => a.role === b.role && a.path === b.path;

/** The trail after a step from `left` to `next`. A change of filters is no step. */
function followTrail(trail: readonly ILocation[], left: ILocation, next: ILocation, step: 'forward' | 'back' | 'instead'): readonly ILocation[] {
  if (left.role !== next.role) {
    return [];
  }
  if (isSamePage(left, next) || step === 'instead') {
    return trail;
  }
  if (step === 'back') {
    const index = trail.map(page => isSamePage(page, next)).lastIndexOf(true);
    return trail.slice(0, Math.max(index, 0));
  }
  return [...trail, left].slice(-MAX_TRAIL);
}

/**
 * Router on the hash of the page address. It listens to `hashchange` and writes only its own hash, so it never touches
 * SharePoint's own navigation. Hashes that do not start with a role (page anchors) are ignored.
 */
export const RouterProvider: React.FC<IRouterProviderProps> = ({ roles, initialRole, confirmLeave, children }) => {
  const [location, setLocation] = React.useState(() => resolve(startHash(window.location), roles, initialRole));
  const trail = React.useRef<readonly ILocation[]>([]);
  const current = React.useRef(location);
  current.current = location;
  const blockers = React.useRef(new Set<object>());

  const commit = React.useCallback((next: ILocation, replace: boolean, step: 'forward' | 'back' | 'instead'): void => {
    const hash = buildHash(next.role, next.path, next.query);
    if (hash !== window.location.hash) {
      const url = `${window.location.pathname}${window.location.search}${hash}`;
      if (replace) {
        window.history.replaceState(window.history.state, '', url);
      } else {
        window.history.pushState(window.history.state, '', url);
      }
    }
    trail.current = followTrail(trail.current, current.current, next, step);
    current.current = next;
    setLocation(next);
  }, []);

  const guarded = React.useCallback(async (action: () => void, onRefused?: () => void): Promise<void> => {
    if (blockers.current.size > 0) {
      if (!(await confirmLeave())) {
        onRefused?.();
        return;
      }
      blockers.current.clear();
    }
    action();
  }, [confirmLeave]);

  React.useEffect(() => {
    const onHashChange = (): void => {
      const parsed = parseHash(window.location.hash);
      if (!parsed.role) {
        return;
      }
      const previous = current.current;
      const next = resolve(window.location.hash, roles, previous.role);
      if (buildHash(next.role, next.path, next.query) === buildHash(previous.role, previous.path, previous.query)) {
        return;
      }
      guarded(
        // The buttons of the browser: back when it leads to the page before, otherwise a link or "forward".
        () => {
          const last = trail.current[trail.current.length - 1];
          commit(next, true, last && isSamePage(last, next) ? 'back' : 'forward');
        },
        () => window.history.pushState(window.history.state, '', buildHash(previous.role, previous.path, previous.query))
      ).catch(() => undefined);
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onHashChange);
    };
  }, [roles, commit, guarded]);

  React.useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (blockers.current.size > 0) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const router = React.useMemo<IRouter>(() => ({
    location,
    params: {},
    trail: trail.current,
    navigate: (path, options = {}) => {
      const next: ILocation = { role: options.role ?? current.current.role, path, query: {} };
      const query = options.query ?? {};
      Object.keys(query).forEach(key => {
        const value = query[key];
        if (value !== undefined && value !== '') {
          next.query[key] = value;
        }
      });
      // Filters change only the query and replace the address. Another query as a new step, such as leaving "?edit=1", can lose input.
      const isFilter = !!options.replace && next.role === current.current.role && next.path === current.current.path;
      const step = options.isBack ? 'back' : options.replace ? 'instead' : 'forward';
      if (options.force || isFilter) {
        if (options.force) {
          blockers.current.clear();
        }
        commit(next, !!options.replace, step);
      } else {
        guarded(() => commit(next, !!options.replace, step)).catch(() => undefined);
      }
    },
    href: (path, options = {}) => buildHash(options.role ?? location.role, path, options.query),
    goBack: () => window.history.back(),
    setBlocker: (blocker, isBlocking) => {
      if (isBlocking) {
        blockers.current.add(blocker);
      } else {
        blockers.current.delete(blocker);
      }
    }
  }), [location, commit, guarded]);

  return <RouterContext.Provider value={router}>{children}</RouterContext.Provider>;
};

/** Gives the open screen its parameters. */
export const ParamsProvider: React.FC<{ params: Record<string, string>; children?: React.ReactNode }> = ({ params, children }) => {
  const router = useRouter();
  const value = React.useMemo(() => ({ ...router, params }), [router, params]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
};

export function useRouter(): IRouter {
  const router = React.useContext(RouterContext);
  if (!router) {
    throw new Error('useRouter needs a RouterProvider around it.');
  }
  return router;
}

/** Asks before leaving while `isDirty` is true: inside the app and when the browser tab is closed. */
export function useUnsavedChanges(isDirty: boolean): void {
  const { setBlocker } = useRouter();
  const token = React.useRef({}).current;
  React.useEffect(() => {
    setBlocker(token, isDirty);
    return () => setBlocker(token, false);
  }, [isDirty, setBlocker, token]);
}

export interface ILinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  inRole?: Role;
  query?: Record<string, string | undefined>;
  isBack?: boolean;
}

/** Link to a screen. Works with "open in new tab" and with the keyboard. */
export const RouteLink: React.FC<ILinkProps> = ({ to, inRole, query, isBack, onClick, children, ...rest }) => {
  const router = useRouter();
  return (
    <a
      {...rest}
      href={router.href(to, { role: inRole, query })}
      onClick={event => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        router.navigate(to, { role: inRole, query, isBack });
      }}
      data-interception="off"
    >
      {children}
    </a>
  );
};
