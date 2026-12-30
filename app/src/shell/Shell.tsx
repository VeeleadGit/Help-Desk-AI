import { SearchBox } from '@fluentui/react';
import * as React from 'react';
import { EmptyState, ErrorBoundary, IconButton, Loading, Logo, requestTitleFocus, useDismissQuestion, useMessages } from '../components';
import { AppUpdateNotice } from '../features/aiAdmin/AppUpdateNotice';
import { AssistantHost, useHasAi } from '../features/assistant';
import { NotificationBell } from '../features/notifications/NotificationBell';
import { SetupNotice } from '../features/setup';
import { format, shellStrings } from '../loc';
import { product } from '../product';
import { Account, RoleSwitch } from './AccountMenu';
import { useApp } from './context';
import { currentItem, MENUS, type View, VIEW_HOME, ViewContext, viewOf } from './menu';
import { ParamsProvider, RouteLink, useRouter } from './router';
import { allRoutes } from './routes';
import { type IRoute, matchRoute } from './routing';
import { readMenuChoice, SideMenu, storeMenuChoice } from './SideMenu';
import styles from './Shell.module.scss';
import { AppLayoutContext } from './useAppLayout';
import { FullWindowContext } from './useFullWindow';
import { useMenuCounts } from './useMenuCounts';

const EMAIL_RETRY_MS = 10 * 60000;
const STAFF_TASKS_MS = 60000;
const MESSAGE_FOR_NEXT_PAGE_MS = 1500;
const lazyScreens = new Map<IRoute, React.LazyExoticComponent<React.ComponentType>>();

function screenOf(route: IRoute): React.LazyExoticComponent<React.ComponentType> {
  let screen = lazyScreens.get(route);
  if (!screen) {
    screen = React.lazy(() => route.load().catch(error => {
      // A part that could not be downloaded must be asked for again next time.
      lazyScreens.delete(route);
      throw error;
    }));
    lazyScreens.set(route, screen);
  }
  return screen;
}

/** Menu, header and the open screen. */
const VIEW_KEY = 'hd-view';
/** The view of this browser tab. Pages of both views, such as the settings, keep it after a refresh. */
function readView(): string | null {
  try {
    return window.sessionStorage.getItem(VIEW_KEY);
  } catch {
    return null;
  }
}
function writeView(view: View): void {
  try {
    window.sessionStorage.setItem(VIEW_KEY, view);
  } catch {
    // Without storage the view starts with the role.
  }
}

export const Shell: React.FC = () => {
  const { user, role, site, branding, host, services } = useApp();
  const messages = useMessages();
  const router = useRouter();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const { size, isFilled } = React.useContext(AppLayoutContext);
  const fullWindow = React.useContext(FullWindowContext);
  const isNarrow = size === 'narrow';
  const [menuChoice, setMenuChoice] = React.useState(() => ({ medium: readMenuChoice('medium'), wide: readMenuChoice('wide') }));
  const menuMode = size === 'narrow' ? 'panel' : menuChoice[size];
  const toggleMenu = (): void => {
    if (size !== 'narrow') {
      const next = menuChoice[size] === 'full' ? 'icons' : 'full';
      storeMenuChoice(size, next);
      setMenuChoice({ ...menuChoice, [size]: next });
    }
  };
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const mainRef = React.useRef<HTMLElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const navRef = React.useRef<HTMLElement>(null);
  const menuButtonRef = React.useRef<HTMLSpanElement>(null);
  const { path } = router.location;
  const access = { isSiteOwner: user.isSiteOwner };
  const visible = allRoutes.filter(route => route.roles.indexOf(role) >= 0 && (!route.isVisible || route.isVisible(access)));
  const match = matchRoute(visible, role, path);
  const title = branding.productTitle || product.name;

  const isAdmin = user.isSiteOwner && user.roles.indexOf('supervisor') >= 0;
  const lastView = React.useRef<View>(isAdmin && readView() === 'admin' ? 'admin' : role);
  const view = viewOf(role, isAdmin, path, lastView.current);
  lastView.current = view;
  React.useEffect(() => writeView(view), [view]);
  // Each page in the history of the browser knows its view, so that "Back" also returns to it.
  React.useEffect(() => {
    window.history.replaceState({ ...window.history.state, [VIEW_KEY]: view }, '');
  }, [view, router.location]);
  React.useEffect(() => {
    const onPopState = ({ state }: PopStateEvent): void => {
      const last = (state as Record<string, View> | null)?.[VIEW_KEY];
      if (last && MENUS[last]) {
        lastView.current = last;
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const views: View[] = [...user.roles, ...(isAdmin ? ['admin' as const] : [])];
  const hasAi = useHasAi();
  const counts = useMenuCounts(MENUS[view], `${role}${path}`);
  const openView = (next: View): void => {
    // Chosen by hand, so that it also holds on a page of both views.
    lastView.current = next;
    router.navigate(VIEW_HOME[next], { role: next === 'admin' ? 'supervisor' : next });
  };

  const address = `${role}${path}`;
  const isFirstPage = React.useRef(true);
  const isFilledRef = React.useRef(isFilled);
  isFilledRef.current = isFilled;
  const lastAddress = React.useRef(address);
  if (lastAddress.current !== address) {
    // Before the new screen appears, so that its title can take the focus.
    lastAddress.current = address;
    requestTitleFocus();
  }
  const dismissQuestion = useDismissQuestion();
  React.useEffect(() => {
    setIsMenuOpen(false);
    dismissQuestion();
    // The page that opens with the app stays where the host put it. Every other page starts at its top, also when it was open before.
    if (isFirstPage.current) {
      isFirstPage.current = false;
      return;
    }
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = 0;
    }
    // Without a height of its own the app scrolls with the page around it: only back to the start of the app, never above it.
    const frame = frameRef.current;
    if (!isFilledRef.current && frame && frame.getBoundingClientRect().top < 0) {
      frame.scrollIntoView?.({ block: 'start' });
    }
  }, [address, dismissQuestion]);

  const place = `${address}?${JSON.stringify(router.location.query)}`;
  React.useEffect(() => {
    // "Saved" belongs to the page before, unless that page has just shown it and then opened this one.
    messages.clearDone(MESSAGE_FOR_NEXT_PAGE_MS);
  }, [place, messages]);

  React.useEffect(() => {
    if (isMenuOpen) {
      navRef.current?.querySelector('a')?.focus();
    }
  }, [isMenuOpen]);
  const closeWithEscape = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape' && isMenuOpen) {
      event.stopPropagation();
      setIsMenuOpen(false);
      menuButtonRef.current?.querySelector('button')?.focus();
    }
  };

  React.useEffect(() => {
    if (role === 'requester') {
      return undefined;
    }
    const run = (): void => {
      if (document.visibilityState !== 'hidden') {
        services.tickets.runStaffTasks().catch(() => undefined);
      }
    };
    run();
    const timer = setInterval(run, STAFF_TASKS_MS);
    return () => clearInterval(timer);
  }, [role, services]);

  React.useEffect(() => {
    // For every role: an e-mail leaves from the mailbox of the person who acted, so only their browser can send it again.
    const run = (): void => {
      services.notifications.retryEmails().catch(() => undefined);
    };
    run();
    const timer = setInterval(run, EMAIL_RETRY_MS);
    return () => clearInterval(timer);
  }, [services]);

  const Screen = match && screenOf(match.route);

  const brand = (
    <RouteLink to={VIEW_HOME[view]} className={styles.brand}>
      {isOwnImage(branding.logoUrl, host.sharePointOrigin)
        ? <img src={branding.logoUrl} alt="" className={styles.logo} />
        : <Logo />}
      <span className={styles.brandName} title={title}>{title}</span>
      {!isNarrow && site.siteTitle && site.siteTitle !== title && <span className={styles.brandSite}>{site.siteTitle}</span>}
    </RouteLink>
  );
  const menu = (
    <nav ref={navRef} id="hd-nav" onKeyDown={closeWithEscape} aria-label={shellStrings.navigation} className={`${styles.nav} ${menuMode === 'icons' ? styles.navIcons : ''} ${isMenuOpen ? styles.navOpen : ''}`}>
      <SideMenu sections={MENUS[view]} current={currentItem(view, path, router.location.query)} counts={counts} hasAi={hasAi} mode={menuMode}
        onToggle={isNarrow ? undefined : toggleMenu} onOpened={() => setIsMenuOpen(false)} />
    </nav>
  );

  return (
    <>
      <a className={styles.skip} href="#hd-main" onClick={event => {
        event.preventDefault();
        mainRef.current?.focus();
      }}>
        {shellStrings.skipToContent}
      </a>
      <div ref={frameRef} className={styles.frame}>
          <header className={styles.header}>
            <span ref={menuButtonRef} className={styles.menuButton} onKeyDown={closeWithEscape}>
              <IconButton iconProps={{ iconName: 'GlobalNavButton' }} ariaLabel={isMenuOpen ? shellStrings.closeMenu : shellStrings.openMenu}
                aria-expanded={isMenuOpen} aria-controls="hd-nav" onClick={() => setIsMenuOpen(!isMenuOpen)} />
            </span>
            {brand}
            <RoleSwitch view={view} views={views} onChange={openView} />
            <div className={styles.search}>
              <SearchBox ariaLabel={shellStrings.searchLabel} placeholder={shellStrings.searchPlaceholder}
                onSearch={text => {
                  if (text?.trim()) {
                    router.navigate('/search', { query: { q: text.trim() } });
                  }
                }} />
            </div>
            <div className={styles.headerEnd}>
              {/* Opened from the search and from pages. */}
              <ErrorBoundary resetKey={role}>
                <AssistantHost hasButton={false} />
              </ErrorBoundary>
              <NotificationBell />
              {fullWindow.isAvailable && (
                <IconButton iconProps={{ iconName: fullWindow.isFull ? 'BackToWindow' : 'FullScreen' }} onClick={fullWindow.toggle}
                  ariaLabel={fullWindow.isFull ? shellStrings.showPage : shellStrings.fillWindow} title={fullWindow.isFull ? shellStrings.showPage : shellStrings.fillWindow} />
              )}
              <Account name={user.person.name} view={view} />
            </div>
            {/* Under the header, which stays in view, so the menu can be opened from every place of a long page. */}
            {isNarrow && menu}
          </header>
        <div className={styles.shellRow}>
          {!isNarrow && menu}
            <div ref={scrollerRef} className={styles.scroller} data-is-scrollable="true">
              <main id="hd-main" ref={mainRef} tabIndex={-1} className={styles.main}>
                <div className={styles.notices}>
                  <SetupNotice />
                  <AppUpdateNotice />
                </div>
                <ErrorBoundary resetKey={address}>
                  {match && Screen ? (
                    <ParamsProvider params={match.params}>
                      <React.Suspense fallback={<Loading shape="page" />}>
                        {/* A new key per address: a form never keeps the values of another item. */}
                        <ViewContext.Provider value={view}><Screen key={address} /></ViewContext.Provider>
                      </React.Suspense>
                    </ParamsProvider>
                  ) : (
                    <EmptyState isScreen icon="PageRemove" title={shellStrings.notFoundTitle} text={shellStrings.notFoundText}>
                      <RouteLink to={VIEW_HOME[view]}>{shellStrings.goHome}</RouteLink>
                    </EmptyState>
                  )}
                </ErrorBoundary>
              </main>
              <footer className={styles.footer}>
                <span>{product.name} {host.appVersion}</span>
                <span>{format(shellStrings.timesIn, site.timeZone.label || site.timeZone.id)}</span>
                <a href={product.publisher.supportUrl} target="_blank" rel="noopener noreferrer" data-interception="off">{shellStrings.support}</a>
                <a href={product.publisher.privacyUrl} target="_blank" rel="noopener noreferrer" data-interception="off">{shellStrings.privacy}</a>
                <RouteLink to="/licences">{shellStrings.licences}</RouteLink>
              </footer>
            </div>
        </div>
      </div>
    </>
  );
};

/** The logo comes from the customer's own SharePoint: another address would learn who opens the helpdesk. */
function isOwnImage(url: string, origin: string): boolean {
  if (!url) {
    return false;
  }
  try {
    return new URL(url, origin).origin === new URL(origin).origin;
  } catch {
    return false;
  }
}
