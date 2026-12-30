import * as React from 'react';
import { type AppError, toAppError } from '../../domain';
import type { IProvisioner, ISetupOptions, ISetupProgress, ISetupResult } from '../../provisioning/contracts';

export interface ISetupRun {
  isRunning: boolean;
  progress: ISetupProgress;
  /** How often each step was reported. A list is worked on three times. */
  finished: Readonly<Record<string, number>>;
  /** Of the last run that got as far as doing something. */
  result: ISetupResult | undefined;
  /** Setup did not start or stopped as a whole. */
  error: AppError | undefined;
  start: (options: ISetupOptions) => Promise<ISetupResult | undefined>;
  clear: () => void;
}

const NONE: ISetupProgress = { percent: 0, current: '' };

/** Runs setup once at a time, shows its progress and warns before the window is closed meanwhile. */
export function useSetupRun(provisioner: IProvisioner): ISetupRun {
  const [state, setState] = React.useState<Omit<ISetupRun, 'start' | 'clear'>>({ isRunning: false, progress: NONE, finished: {}, result: undefined, error: undefined });
  const isMounted = React.useRef(true);
  React.useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const { isRunning } = state;
  React.useEffect(() => {
    if (!isRunning) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isRunning]);

  const update = (change: Partial<typeof state>): void => {
    if (isMounted.current) {
      setState(current => ({ ...current, ...change }));
    }
  };
  return {
    ...state,
    clear: () => update({ result: undefined, error: undefined }),
    start: async options => {
      update({ isRunning: true, progress: NONE, finished: {}, result: undefined, error: undefined });
      try {
        const result = await provisioner.run(options, progress => {
          if (isMounted.current) {
            setState(current => ({ ...current, progress, finished: { ...current.finished, [progress.current]: (current.finished[progress.current] ?? 0) + 1 } }));
          }
        });
        update({ isRunning: false, result });
        return result;
      } catch (error) {
        update({ isRunning: false, error: toAppError(error) });
        return undefined;
      }
    }
  };
}
