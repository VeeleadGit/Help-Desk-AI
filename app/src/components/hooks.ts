import * as React from 'react';
import { type AppError, DEFAULT_PAGE_SIZE, type IPage, reportFault, toAppError } from '../domain';
import { useMessages } from './Messages';

export interface IAsyncState<T> {
  data: T | undefined;
  error: AppError | undefined;
  /** True also while data is read again; `data` then keeps the old value. */
  isLoading: boolean;
  reload: () => void;
  /** Puts a changed value on the screen without reading again. */
  setData: (data: T) => void;
}

/** Reads data when the screen opens and when a value in `dependencies` changes. Late answers are ignored. */
export function useAsync<T>(load: () => Promise<T>, dependencies: React.DependencyList): IAsyncState<T> {
  const [state, setState] = React.useState<{ data?: T; error?: AppError; isLoading: boolean }>({ isLoading: true });
  const [round, setRound] = React.useState(0);
  const loader = React.useRef(load);
  loader.current = load;

  React.useEffect(() => {
    let isCurrent = true;
    setState(previous => ({ data: previous.data, isLoading: true }));
    loader.current().then(
      data => {
        if (isCurrent) {
          setState({ data, isLoading: false });
        }
      },
      error => {
        if (isCurrent) {
          reportFault(toAppError(error));
          setState(previous => ({ data: previous.data, error: toAppError(error), isLoading: false }));
        }
      }
    );
    return () => {
      isCurrent = false;
    };
    // The caller lists what the loader depends on.
  }, [...dependencies, round]);

  const reload = React.useCallback(() => setRound(value => value + 1), []);
  const setData = React.useCallback((data: T) => setState({ data, isLoading: false }), []);
  return { data: state.data, error: state.error, isLoading: state.isLoading, reload, setData };
}

export interface IPagedState<T> extends IAsyncState<IPage<T>> {
  items: T[];
  /** Starts at 1. */
  page: number;
  hasNext: boolean;
  next: () => void;
  previous: () => void;
}

/** One page at a time from a service. Goes back to page 1 when a value in `dependencies` changes. */
export function usePagedList<T>(
  loadPage: (request: { cursor?: string; pageSize: number }) => Promise<IPage<T>>,
  dependencies: React.DependencyList,
  pageSize: number = DEFAULT_PAGE_SIZE
): IPagedState<T> {
  // One entry per visited page; the first page has no cursor. `key` ties the list to the filters it was made for.
  const key = React.useRef(0);
  const last = React.useRef(dependencies);
  if (last.current.length !== dependencies.length || last.current.some((value, i) => !Object.is(value, dependencies[i]))) {
    last.current = dependencies;
    key.current++;
  }
  const [position, setPosition] = React.useState<{ key: number; cursors: (string | undefined)[] }>({ key: 0, cursors: [undefined] });
  const cursors = position.key === key.current ? position.cursors : [undefined];
  const cursor = cursors[cursors.length - 1];
  const state = useAsync(() => loadPage({ cursor, pageSize }), [key.current, cursor, pageSize]);
  const nextCursor = state.data?.nextCursor;

  return {
    ...state,
    items: state.data?.items ?? [],
    page: cursors.length,
    hasNext: !!nextCursor,
    next: () => {
      if (nextCursor && !state.isLoading) {
        setPosition({ key: key.current, cursors: [...cursors, nextCursor] });
      }
    },
    previous: () => {
      if (cursors.length > 1) {
        setPosition({ key: key.current, cursors: cursors.slice(0, -1) });
      }
    }
  };
}

export interface IActionOptions<T> {
  /** Message after success. */
  success?: string | ((result: T) => string | undefined);
  onSuccess?: (result: T) => void;
  /** Own words for broken rules, by `AppError.rule`. */
  ruleTexts?: Record<string, string>;
  /** Return true when the screen shows the error itself. */
  onError?: (error: AppError) => boolean | void;
}

/** Runs a user action: one at a time, with a success message and an error message that stays until it is closed. */
export function useAction(): { isBusy: boolean; run: <T>(action: () => Promise<T>, options?: IActionOptions<T>) => Promise<T | undefined> } {
  const messages = useMessages();
  const [isBusy, setIsBusy] = React.useState(false);
  const busy = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = React.useCallback(async <T,>(action: () => Promise<T>, options: IActionOptions<T> = {}): Promise<T | undefined> => {
    if (busy.current) {
      return undefined;
    }
    busy.current = true;
    setIsBusy(true);
    messages.clearDone();
    try {
      const result = await action();
      const text = typeof options.success === 'function' ? options.success(result) : options.success;
      if (text) {
        messages.show({ kind: 'success', text });
      }
      options.onSuccess?.(result);
      return result;
    } catch (caught) {
      const error = toAppError(caught);
      reportFault(error);
      if (!options.onError?.(error)) {
        messages.showError(error, options.ruleTexts);
      }
      return undefined;
    } finally {
      busy.current = false;
      if (mounted.current) {
        setIsBusy(false);
      }
    }
  }, [messages]);

  return { isBusy, run };
}

/** The value after it has not changed for `delay` milliseconds. For search boxes. */
export function useDebounced<T>(value: T, delay: number = 350): T {
  const [settled, setSettled] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
