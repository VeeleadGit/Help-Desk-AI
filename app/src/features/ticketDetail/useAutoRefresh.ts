import * as React from 'react';

export const REFRESH_MS = 60000;

/**
 * Calls `reload` every 60 seconds while the browser tab is visible, and at once when a tab that was hidden for longer
 * comes back. `data` is the value that was read last, `isPaused` stops it, for example while rows are selected.
 */
export function useAutoRefresh({ data, isLoading, reload, isPaused = false }: {
  data: unknown; isLoading: boolean; reload: () => void; isPaused?: boolean;
}): void {
  const busy = React.useRef(isLoading);
  busy.current = isLoading;
  const lastRead = React.useRef(Date.now());
  React.useEffect(() => {
    lastRead.current = Date.now();
  }, [data]);

  React.useEffect(() => {
    if (isPaused) {
      return undefined;
    }
    const refresh = (): void => {
      if (document.visibilityState !== 'hidden' && !busy.current && Date.now() - lastRead.current >= REFRESH_MS - 1000) {
        lastRead.current = Date.now();
        reload();
      }
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload, isPaused]);
}
