import * as React from 'react';
import { type IAsyncState, useAsync } from '../../components';
import type { IDateRange } from '../../domain';
import type { IReport } from '../../services/contracts';
import { useApp, useServices } from '../../shell/context';
import { useRouter } from '../../shell/router';
import { type IPeriodChoice, isValidChoice, type PeriodKey, resolvePeriod, siteDate } from './periods';

/**
 * Filters live in the address, so that they survive a reload and can be shared. Search text does not: it can hold
 * names, and addresses end up in browser histories.
 */
export function useQueryFilters(): [Record<string, string>, (change: Record<string, string | undefined>) => void] {
  const { location, navigate } = useRouter();
  return [location.query, change => navigate(location.path, { query: { ...location.query, ...change }, replace: true })];
}

export interface IPeriodState {
  /** What the fields show; can be incomplete while the user types. */
  choice: IPeriodChoice;
  isValid: boolean;
  options: readonly PeriodKey[];
  /** Changes when figures must be read again. */
  id: string;
  resolve: () => Promise<IDateRange>;
  change: (choice: IPeriodChoice) => void;
}

/** The period in the address. While the chosen dates are not valid, the last valid period stays in use. */
export function usePeriod(options: readonly PeriodKey[], initial: PeriodKey): IPeriodState {
  const [query, setQuery] = useQueryFilters();
  const { site, services } = useApp();
  const key = options.find(option => option === query.period) ?? initial;
  const choice: IPeriodChoice = key === 'custom' ? { key, from: query.from, to: query.to } : { key };
  const isValid = isValidChoice(choice);
  const used = React.useRef<IPeriodChoice>({ key: initial });
  if (isValid) {
    used.current = choice;
  }
  const active = used.current;
  const resolve = (): Promise<IDateRange> => resolvePeriod(active, services.reports, site.timeZone.id);

  return {
    choice, isValid, options, resolve,
    id: [active.key, active.from, active.to].join('|'),
    change: next => {
      const write = ({ from, to }: Pick<IPeriodChoice, 'from' | 'to'>): void =>
        setQuery({ period: next.key === initial ? undefined : next.key, from, to });
      if (next.key !== 'custom') {
        write({});
      } else if (next.from || next.to) {
        write(next);
      } else {
        // Start with the dates of the period shown before.
        resolve().then(
          range => write({
            from: range.from && siteDate(range.from, site.timeZone.id),
            to: range.to && siteDate(range.to, site.timeZone.id)
          }),
          () => write({})
        );
      }
    }
  };
}

/** Reads figures for a period. `refresh` also forgets the tickets kept in memory. */
export function useReport<T extends IReport<unknown>>(
  load: (range: IDateRange) => Promise<T>, period: IPeriodState, dependencies: React.DependencyList = []
): IAsyncState<T> & { refresh: () => void } {
  const services = useServices();
  const state = useAsync(async () => load(await period.resolve()), [services, period.id, ...dependencies]);
  return {
    ...state,
    refresh: () => {
      services.reports.refresh();
      state.reload();
    }
  };
}
