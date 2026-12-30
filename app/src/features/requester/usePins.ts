import * as React from 'react';
import type { AppError } from '../../domain';
import { useAction, useAsync } from '../../components';
import { useServices } from '../../shell/context';

export interface IPins {
  /** Undefined until they are read. */
  ids: number[] | undefined;
  error: AppError | undefined;
  isBusy: boolean;
  toggle: (ticketId: number) => void;
}

const NONE: number[] = [];

/** Pinned tickets of the requester. When they cannot be read, the list works without them. */
export function usePins(): IPins {
  const { tickets } = useServices();
  const state = useAsync(() => tickets.getPins('requester'), [tickets]);
  const { run, isBusy } = useAction();
  const ids = state.data ?? (state.error ? NONE : undefined);
  const toggle = React.useCallback((ticketId: number): void => {
    const isPinned = (ids ?? NONE).indexOf(ticketId) >= 0;
    run(() => tickets.setPinned('requester', ticketId, !isPinned), { onSuccess: state.setData }).catch(() => undefined);
  }, [ids, run, tickets, state.setData]);
  return { ids, error: state.error, isBusy, toggle };
}
