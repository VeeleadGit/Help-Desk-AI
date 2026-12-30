import type { ErrorCode } from './common';
import type { IPerson } from './common';

/** What the app knows about a fault. No text of tickets, notes or articles: the screenshot is the only picture of the content. */
export interface INewErrorEntry {
  code: ErrorCode;
  message: string;
  /** Address of the screen inside the app, without search words. */
  page: string;
  /** Correlation ID of SharePoint or Azure, for support. */
  reference?: string;
  appVersion: string;
  browser: string;
}

export interface IErrorEntry extends INewErrorEntry {
  id: number;
  at: string;
  by: IPerson;
  /** Address of the picture on the SharePoint host. */
  screenshotUrl?: string;
}

type Listener = (error: Error) => void;
const listeners = new Set<Listener>();

/** Tells the error log about a fault that a person sees. Whoever catches an error calls this; nobody waits for it. */
export function reportFault(error: Error): void {
  listeners.forEach(listener => listener(error));
}

export function onFault(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
