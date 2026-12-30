import { ThemeProvider } from '@fluentui/react';
import * as React from 'react';
import {
  buildTheme, ConfirmProvider, controlStyles, DefaultButton, describeError, EmptyState, ErrorBoundary, type IHostTheme, Loading, MessagesProvider,
  PrimaryButton, requestTitleFocus, setFormatOptions, themeVariables, useConfirm, useModernIcons
} from '../components';
import type { ISiteInfo } from '../data/contracts';
import { type AppError, type BrandColors, type IBranding, type ICurrentUser, reportFault, type Role, toAppError } from '../domain';
import { SetupHost } from '../features/setup';
import { format, loadLocale, sharedStrings, shellStrings } from '../loc';
import type { SetupState } from '../services/contracts';
import { AppContext, type IAppContext, type IAppParts } from './context';
import { RouterProvider, useRouter } from './router';
import { HOME_PATH } from './routing';
import { Shell } from './Shell';
import { AppLayoutContext, useAppLayout } from './useAppLayout';
import { useFocusKeeper } from './useFocusKeeper';
import { FullWindowContext, useFullWindow } from './useFullWindow';
import styles from './Shell.module.scss';
import { useErrorLog } from './useErrorLog';

export interface IHelpdeskAppProps {
  parts: IAppParts;
  theme?: IHostTheme;
  /** The host lets the app cover the whole page. */
  canFillWindow?: boolean;
}

type Start =
  | { step: 'loading' }
  | { step: 'failed'; error: AppError }
  | { step: 'setup'; state: SetupState; canRun: boolean }
  | { step: 'noAccess'; user: ICurrentUser }
  | { step: 'ready'; user: ICurrentUser; site: ISiteInfo; branding: IBranding; initialRole: Role };

/** Root of the app: theme, messages, start-up checks, then the shell. */
export const HelpdeskApp: React.FC<IHelpdeskAppProps> = ({ parts, theme: hostTheme, canFillWindow = false }) => {
  // Known after the start. Until then, and without a choice, the app has its own colours.
  const [colors, setColors] = React.useState<BrandColors>('app');
  const theme = React.useMemo(() => buildTheme(hostTheme, colors), [hostTheme, colors]);
  const variables = React.useMemo(() => themeVariables(theme), [theme]);
  const root = React.useRef<HTMLDivElement>(null);
  useModernIcons();
  useErrorLog(parts.services, root);
  useFocusKeeper(root);
  // Someone without access, or a site without setup, needs the menus of SharePoint to go on.
  const [isStuck, setIsStuck] = React.useState(false);
  const fullWindow = useFullWindow(canFillWindow && !isStuck);
  const layout = useAppLayout(root, fullWindow.isFull);
  const height = layout.height === undefined ? {} : { '--hd-app-height': `${layout.height}px` };
  return (
    // Dialogs and menus are drawn at the end of the page, outside our element, so they need the variables too.
    <ThemeProvider applyTo="none" theme={{
      ...theme, components: { ...theme.components, ...controlStyles, Layer: { styles: { root: variables } } }
    }}>
      <div ref={root} className={`${styles.root} ${layout.isFilled ? styles.filled : ''} ${fullWindow.isFull ? styles.fullWindow : ''}`} style={{ ...variables, ...height } as React.CSSProperties}>
        <ErrorBoundary>
          <ConfirmProvider>
            <MessagesProvider>
              <AppLayoutContext.Provider value={layout}>
                <FullWindowContext.Provider value={fullWindow}>
                  <StartUp parts={parts} onColors={setColors} onStuck={setIsStuck} />
                </FullWindowContext.Provider>
              </AppLayoutContext.Provider>
            </MessagesProvider>
          </ConfirmProvider>
        </ErrorBoundary>
      </div>
    </ThemeProvider>
  );
};

async function start({ services, provisioner, host }: IAppParts, isAfterSetup: boolean): Promise<Start> {
  await loadLocale(host.cultureName);
  // All at once, because each call takes a part of a second. A site without setup, or a user without access, never needs the last three.
  const userCall = services.users.refreshUser();
  const settingsCall = Promise.all([services.users.getSiteInfo(), services.configuration.get('branding'), services.users.getLastRole()]);
  userCall.catch(() => undefined);
  settingsCall.catch(() => undefined);
  const state = await provisioner.getState();
  if (state === 'missing' || state === 'incomplete') {
    return { step: 'setup', state, canRun: await provisioner.canRun() };
  }
  const user = await userCall;
  if (user.roles.length === 0) {
    return { step: 'noAccess', user };
  }
  const [site, branding, lastRole] = await settingsCall;
  setFormatOptions({ cultureName: host.cultureName, timeZone: site.timeZone.id });
  // Whoever ran Setup goes on with the configuration, not with an empty list of own tickets.
  const isNext = isAfterSetup && user.roles.indexOf('supervisor') >= 0;
  return { step: 'ready', user, site, branding, initialRole: isNext ? 'supervisor' : lastRole ?? user.roles[0] };
}

const StartUp: React.FC<{ parts: IAppParts; onColors: (colors: BrandColors) => void; onStuck: (isStuck: boolean) => void }> = ({ parts, onColors, onStuck }) => {
  const [status, setStatus] = React.useState<Start>({ step: 'loading' });
  const [round, setRound] = React.useState(0);
  const isAfterSetup = React.useRef(false);
  const restart = React.useCallback(() => {
    // The button is gone while the app starts again, so the title of the next page takes the focus.
    requestTitleFocus();
    setRound(value => value + 1);
  }, []);

  const finishSetup = React.useCallback(() => {
    isAfterSetup.current = true;
    restart();
  }, [restart]);

  React.useEffect(() => {
    let isCurrent = true;
    setStatus({ step: 'loading' });
    start(parts, isAfterSetup.current).then(
      result => {
        if (isCurrent) {
          if (result.step === 'ready') {
            onColors(result.branding.colors);
          }
          setStatus(result);
        }
      },
      error => {
        if (isCurrent) {
          reportFault(toAppError(error));
          setStatus({ step: 'failed', error: toAppError(error) });
        }
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [parts, round, onColors]);

  const { step } = status;
  React.useEffect(() => onStuck(step !== 'loading' && step !== 'ready'), [step, onStuck]);

  switch (status.step) {
    case 'loading':
      return <StartArea><Loading label={shellStrings.starting} shape="start" /></StartArea>;
    case 'failed': {
      const { text, details } = describeError(status.error);
      return (
        <StartScreen>
          <EmptyState isScreen icon="Error" title={shellStrings.startFailedTitle} text={<>{text} {details}</>}>
            <PrimaryButton text={sharedStrings.retry} onClick={restart} />
          </EmptyState>
        </StartScreen>
      );
    }
    case 'setup':
      return status.canRun ? (
        <StartArea><main className={styles.fill}><SetupHost provisioner={parts.provisioner} services={parts.services} state={status.state} onDone={finishSetup} /></main></StartArea>
      ) : (
        <StartScreen>
          <EmptyState isScreen icon="Settings" title={shellStrings.setupNeededTitle} text={shellStrings.setupNeededText}>
            <DefaultButton text={shellStrings.accessCheckAgain} onClick={restart} />
          </EmptyState>
        </StartScreen>
      );
    case 'noAccess':
      return (
        <StartScreen>
          <EmptyState isScreen icon="Lock" title={shellStrings.accessTitle} text={
            <>
              <p>{shellStrings.accessText}</p>
              <p>{format(shellStrings.accessSignedInAs, status.user.person.name, status.user.person.email)}</p>
            </>
          }>
            <DefaultButton text={shellStrings.accessCheckAgain} onClick={restart} />
          </EmptyState>
        </StartScreen>
      );
    default:
      return <Ready parts={parts} status={status} onColors={onColors} />;
  }
};

/** A state before the app is open. The shell with its own main area is not there yet. */
const StartScreen: React.FC<{ children?: React.ReactNode }> = ({ children }) => <StartArea><main>{children}</main></StartArea>;

/** Scrolls by itself when the app fills the page. */
const StartArea: React.FC<{ children?: React.ReactNode }> = ({ children }) => <div className={styles.scroller} data-is-scrollable="true">{children}</div>;

const Ready: React.FC<{ parts: IAppParts; status: Extract<Start, { step: 'ready' }>; onColors: (colors: BrandColors) => void }> = ({ parts, status, onColors }) => {
  const confirm = useConfirm();
  const confirmLeave = React.useCallback(() => confirm({
    title: sharedStrings.unsavedTitle, text: sharedStrings.unsavedText, confirmText: sharedStrings.unsavedLeave, cancelText: sharedStrings.unsavedStay
  }), [confirm]);
  return (
    <RouterProvider roles={status.user.roles} initialRole={status.initialRole} confirmLeave={confirmLeave}>
      <AppProvider parts={parts} user={status.user} site={status.site} initialBranding={status.branding} onColors={onColors}>
        <Shell />
      </AppProvider>
    </RouterProvider>
  );
};

/** Also used by `renderScreen` in tests. */
export const AppProvider: React.FC<{
  parts: IAppParts; user: ICurrentUser; site: ISiteInfo; initialBranding: IBranding; onColors?: (colors: BrandColors) => void; children?: React.ReactNode;
}> = ({ parts, user, site, initialBranding, onColors, children }) => {
  const router = useRouter();
  const { role } = router.location;
  const [branding, setBranding] = React.useState(initialBranding);
  const { services } = parts;
  // Before any screen asks for data: services apply the rules of the active role. Setting the same role does nothing.
  services.users.setActiveRole(role);

  const value = React.useMemo<IAppContext>(() => ({
    ...parts, user, site, role, branding,
    switchRole: next => router.navigate(HOME_PATH[next], { role: next }),
    refreshBranding: async () => {
      const next = await parts.services.configuration.get('branding');
      setBranding(next);
      onColors?.(next.colors);
    }
  }), [parts, user, site, role, branding, router, onColors]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
