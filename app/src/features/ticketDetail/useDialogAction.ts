import * as React from 'react';
import { type IActionOptions, useAction } from '../../components';
import type { AppError } from '../../domain';

/** Like `useAction`, but the error is shown inside the dialog, because the dialog covers the messages of the page. */
export function useDialogAction(): {
  isBusy: boolean;
  error: AppError | undefined;
  run: <T>(action: () => Promise<T>, options?: IActionOptions<T>) => Promise<T | undefined>;
} {
  const { isBusy, run } = useAction();
  const [error, setError] = React.useState<AppError | undefined>();
  const runInside = React.useCallback(<T,>(action: () => Promise<T>, options: IActionOptions<T> = {}): Promise<T | undefined> => {
    setError(undefined);
    return run(action, {
      ...options,
      onError: failure => {
        setError(failure);
        options.onError?.(failure);
        return true;
      }
    });
  }, [run]);
  return { isBusy, error, run: runInside };
}
