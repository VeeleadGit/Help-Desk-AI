import { Icon } from '@fluentui/react';
import * as React from 'react';
import { type AppError, reportFault } from '../domain';
import { sharedStrings } from '../loc';
import styles from './components.module.scss';
import { ErrorMessage } from './Messages';
import { useTitleFocus } from './Page';
import { Loading } from './Skeleton';

/** The first letters of a name in a circle. The name itself stands beside it, so this is only decoration. */
export const Initials: React.FC<{ name: string; isStrong?: boolean }> = ({ name, isStrong }) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : ''].map(word => (word ?? '').charAt(0)).join('').toUpperCase();
  return <span aria-hidden="true" className={`${styles.initials} ${isStrong ? styles.initialsStrong : ''}`}>{letters || '?'}</span>;
};

export interface IEmptyStateProps {
  title?: string;
  text?: React.ReactNode;
  icon?: string;
  /** Buttons or links. */
  children?: React.ReactNode;
  /** The state is a whole screen: its title is the heading of level 1 and takes the focus after navigation. */
  isScreen?: boolean;
}

const ScreenTitle: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const heading = React.useRef<HTMLHeadingElement>(null);
  useTitleFocus(heading);
  return <h1 ref={heading} tabIndex={-1} className={styles.emptyTitle}>{children}</h1>;
};

export const EmptyState: React.FC<IEmptyStateProps> = ({ title, text, icon = 'Inbox', children, isScreen }) => (
  <div className={styles.empty}>
    <Icon iconName={icon} aria-hidden className={styles.emptyIcon} />
    {isScreen ? <ScreenTitle>{title}</ScreenTitle> : <p className={styles.emptyTitle}>{title ?? sharedStrings.empty}</p>}
    <div className={styles.emptyText}>{text ?? sharedStrings.emptyHint}</div>
    {children && <div className={styles.emptyActions}>{children}</div>}
  </div>
);

export interface IAsyncViewProps<T> {
  state: { data: T | undefined; error: AppError | undefined; isLoading: boolean; reload: () => void };
  isEmpty?: (data: T) => boolean;
  empty?: React.ReactNode;
  loadingLabel?: string;
  /** The outline shown while a whole page is read. */
  shape?: 'page';
  children: (data: T) => React.ReactNode;
}

/** Shows loading, error with retry, empty, or the data. Data stays visible while it is read again or when that fails. */
export function AsyncView<T>({ state, isEmpty, empty, loadingLabel, shape, children }: IAsyncViewProps<T>): React.ReactElement {
  if (state.data === undefined) {
    return state.error ? <ErrorMessage error={state.error} onRetry={state.reload} /> : <Loading label={loadingLabel} shape={shape} />;
  }
  return (
    <div aria-busy={state.isLoading} className={styles.reading}>
      {state.isLoading && <span className={styles.loadingLine} aria-hidden="true" />}
      {state.error && <ErrorMessage error={state.error} onRetry={state.reload} />}
      {isEmpty?.(state.data) ? empty ?? <EmptyState /> : children(state.data)}
    </div>
  );
}

interface IErrorBoundaryProps {
  /** A new value tries again, for example the address of the open screen. */
  resetKey?: string;
  children?: React.ReactNode;
}

/** Keeps a fault in one screen from taking down the app, and the app from taking down the page. */
export class ErrorBoundary extends React.Component<IErrorBoundaryProps, { failed: boolean; resetKey?: string }> {
  public override state: { failed: boolean; resetKey?: string } = { failed: false, resetKey: this.props.resetKey };

  public static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  public static getDerivedStateFromProps(
    props: IErrorBoundaryProps, state: { failed: boolean; resetKey?: string }
  ): { failed: boolean; resetKey?: string } | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  public override componentDidCatch(error: Error): void {
    // Only the type and message: error objects can hold ticket text.
    console.error(`[Helpdesk] A screen failed: ${error.name}`);
    reportFault(error);
  }

  public override render(): React.ReactNode {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <div role="alert">
        <EmptyState title={sharedStrings.errorTitle} text={sharedStrings.errorBoundaryText} icon="Error">
          <button type="button" className={styles.linkButton} onClick={() => this.setState({ failed: false })}>
            {sharedStrings.retry}
          </button>
        </EmptyState>
      </div>
    );
  }
}
