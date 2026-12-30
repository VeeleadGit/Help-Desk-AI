import * as React from 'react';

export interface ILocalPages<T> {
  /** Rows of the open page. */
  items: T[];
  paging: { page: number; hasNext: boolean; next: () => void; previous: () => void };
}

/** Pages through rows that are already in memory: a table with thousands of rows would freeze the browser. */
export function useLocalPages<T>(all: readonly T[], pageSize: number = 50): ILocalPages<T> {
  const [wanted, setWanted] = React.useState(1);
  const last = Math.max(1, Math.ceil(all.length / pageSize));
  // Filters and finished work make the list shorter; then the last page is shown instead of an empty one.
  const page = Math.min(wanted, last);
  return {
    items: all.slice((page - 1) * pageSize, page * pageSize),
    paging: { page, hasNext: page < last, next: () => setWanted(Math.min(page + 1, last)), previous: () => setWanted(Math.max(page - 1, 1)) }
  };
}
