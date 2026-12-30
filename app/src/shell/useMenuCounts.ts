import * as React from 'react';
import { OPEN_STATUSES } from '../domain';
import type { CountName, IMenuSection } from './menu';
import { useApp } from './context';

const REFRESH_MS = 60000;

/** Numbers beside the entries of the menu. They only help: one that cannot be read is left out. */
export function useMenuCounts(menu: readonly IMenuSection[], address: string): Partial<Record<CountName, number>> {
  const { services, user } = useApp();
  const [counts, setCounts] = React.useState<Partial<Record<CountName, number>>>({});
  const names = menu.reduce<CountName[]>((all, { items }) => [...all, ...items.map(item => item.count).filter((name): name is CountName => !!name)], []);
  const wanted = names.join();
  React.useEffect(() => {
    let isCurrent = true;
    const { email } = user.person;
    const statuses = [...OPEN_STATUSES];
    const read: Record<CountName, () => Promise<number>> = {
      myOpenRequests: async () => (await services.reports.getRequesterSummary()).data.open,
      mine: () => services.tickets.count({ assignedTo: email, statuses, isLinked: false }),
      allOpen: () => services.tickets.count({ statuses, isLinked: false })
    };
    const refresh = (): void => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      names.forEach(name => {
        read[name]().then(
          value => isCurrent && setCounts(previous => (previous[name] === value ? previous : { ...previous, [name]: value })),
          () => undefined
        );
      });
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
    // A new page often follows a change, so the numbers are read again.
  }, [services, user, wanted, address]);
  return counts;
}
