import * as React from 'react';
import { onFault } from '../domain';
import type { IServices } from '../services';
import { captureScreen } from './captureScreen';

/** Long enough for the message about the error to be on the picture. */
const UNTIL_SHOWN = 500;

/** Writes faults into the error log, each with a picture of the app. */
export function useErrorLog(services: IServices, root: React.RefObject<HTMLElement>): void {
  React.useEffect(() => {
    const record = (error: Error): void => {
      const page = window.location.hash.replace(/^#/, '') || '/';
      services.errors.record(error, page, async () => {
        await new Promise(resolve => setTimeout(resolve, UNTIL_SHOWN));
        return root.current ? captureScreen(root.current) : undefined;
      }).catch(() => undefined);
    };
    // Promises that nobody catches. Other parts of the page have faults of their own, so only errors of the app count.
    const onRejection = (event: PromiseRejectionEvent): void => {
      if (event.reason instanceof Error && event.reason.name === 'AppError') {
        record(event.reason);
      }
    };
    window.addEventListener('unhandledrejection', onRejection);
    const stop = onFault(record);
    return () => {
      stop();
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [services, root]);
}
