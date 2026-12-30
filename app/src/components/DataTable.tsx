import * as React from 'react';
import { IconButton } from './Buttons';
import type { AppError } from '../domain';
import { format, plural, sharedStrings } from '../loc';
import styles from './components.module.scss';
import { ErrorMessage } from './Messages';
import { CellSkeleton } from './Skeleton';
import { EmptyState } from './States';

export interface IColumn<T> {
  key: string;
  header: string;
  render: (item: T) => React.ReactNode;
  /** The header becomes a button that calls `onSort` with this key. */
  isSortable?: boolean;
  /** First column by default: names the row for screen readers. */
  isRowHeader?: boolean;
  /** A figure: digits of equal width. It starts where its header starts, as every value does. */
  isNumber?: boolean;
  /** Short values such as a number or a date: one line, and no more room than they need. */
  isShort?: boolean;
  /** CSS width, for example "120px". */
  width?: string;
  /** The first to leave its column in a narrow table: the value then stands under the row, with the header as its label. */
  isOptional?: boolean;
}

export interface IDataTableProps<T> {
  /** Read by screen readers: what the table shows. */
  label: string;
  items: readonly T[];
  columns: readonly IColumn<T>[];
  getKey: (item: T) => number | string;
  /** Short name of a row, for its checkbox. */
  getName?: (item: T) => string;
  isLoading?: boolean;
  error?: AppError;
  onRetry?: () => void;
  empty?: React.ReactNode;
  sort?: { key: string; descending: boolean };
  onSort?: (key: string, descending: boolean) => void;
  selected?: readonly (number | string)[];
  onSelect?: (keys: (number | string)[]) => void;
  /** From `usePagedList`. */
  paging?: { page: number; hasNext: boolean; next: () => void; previous: () => void };
  /** Emphasises a row, for example an overdue ticket. The reason must also be visible as text. */
  isHighlighted?: (item: T) => boolean;
}

/** The browser's own checkbox: it knows the state "some rows", which the one of Fluent UI 8 reports wrongly. */
const RowCheckbox: React.FC<{ label: string; isChecked: boolean; isMixed?: boolean; onChange: () => void }> = ({ label, isChecked, isMixed, onChange }) => {
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (input.current) {
      input.current.indeterminate = !!isMixed;
    }
  }, [isMixed]);
  return <input ref={input} type="checkbox" className={styles.checkbox} aria-label={label} checked={isChecked} onChange={onChange} />;
};

/** Below the first width optional columns stand under their row, and only four others fit; below the second, on a phone, the name of the row and one value. */
const NARROW = 700;
const VERY_NARROW = 480;
const SKELETON_ROWS = [0, 1, 2, 3, 4];

/** Room in pixels that a column needs, estimated: reading the real widths would draw every table twice. */
function roomFor(column: IColumn<never>, isName: boolean): number {
  return isName ? 240 : column.width === '1%' ? 56 : column.width?.slice(-2) === 'px' ? parseInt(column.width, 10) : column.isNumber ? 88 : column.isShort ? 148 : 112;
}

/**
 * The width of the table, 0 while it is unknown. It decides which columns fit, not the window: the web part can sit in a narrow
 * column of a wide page. A wide screen at high zoom counts as narrow too, for example 1280 pixels at 400%.
 */
function useWidth(frame: HTMLElement | null): number {
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!frame || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    // A hidden table has no width: it keeps the last one.
    const update = (): void => setWidth(before => frame.offsetWidth || before);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frame]);
  return width;
}

/** The columns that fit. Optional ones leave one after the other, the last first. */
function fittingColumns<T>(columns: readonly IColumn<T>[], rowHeader: IColumn<T>, width: number, used: number): readonly IColumn<T>[] {
  if (width === 0) {
    return columns;
  }
  // A list that starts with something else, for example the turnaround time: on a phone the name needs the whole row.
  if (width < VERY_NARROW && columns[0] !== rowHeader) {
    return [rowHeader];
  }
  if (width < NARROW) {
    const main = columns.filter(column => !column.isOptional || column === rowHeader).slice(0, width < VERY_NARROW ? 2 : 4);
    return columns.filter(column => column === rowHeader || main.indexOf(column) >= 0);
  }
  const shown = [...columns];
  let needed = shown.reduce((sum, column) => sum + roomFor(column as IColumn<never>, column === rowHeader), used);
  for (let index = shown.length - 1; index >= 0 && needed > width; index--) {
    if (shown[index].isOptional && shown[index] !== rowHeader) {
      needed -= roomFor(shown[index] as IColumn<never>, false);
      shown.splice(index, 1);
    }
  }
  return shown;
}

/**
 * Table for every list. A real `<table>`: put a <RouteLink> in the first column to open a row, so that keyboard,
 * screen reader and "open in new tab" work.
 */
export function DataTable<T>(props: IDataTableProps<T>): React.ReactElement {
  const { label, items, columns, getKey, getName, isLoading, error, onRetry, empty, sort, onSort, selected, onSelect, paging, isHighlighted } = props;
  const [frame, setFrame] = React.useState<HTMLDivElement | null>(null);
  const width = useWidth(frame);
  const rowHeader = columns.find(column => column.isRowHeader) ?? columns[0];
  const shown = fittingColumns(columns, rowHeader, width, onSelect ? 40 : 0);
  const below = columns.filter(column => shown.indexOf(column) < 0);
  const sortableBelow = onSort ? below.filter(column => column.isSortable) : [];
  const pageKeys = items.map(getKey);
  const selectedHere = selected ? pageKeys.filter(key => selected.indexOf(key) >= 0) : [];

  const isFirstRead = items.length === 0 && !!isLoading;
  const cellClass = (column: IColumn<T>): string | undefined => column.isNumber ? styles.numberCell : column.isShort ? styles.shortCell : undefined;
  if (items.length === 0 && error && !isLoading) {
    return <ErrorMessage error={error} onRetry={onRetry} />;
  }
  if (items.length === 0 && !isLoading && (!paging || paging.page === 1)) {
    return <div className={styles.tableCard}>{empty ?? <EmptyState />}</div>;
  }

  return (
    <div ref={setFrame} className={`${styles.tableCard} ${styles.reading}`}>
      {isLoading && !isFirstRead && <span className={styles.loadingLine} aria-hidden="true" />}
      {isFirstRead && <span className={styles.visuallyHidden} role="status">{sharedStrings.loading}</span>}
      {error && <ErrorMessage error={error} onRetry={onRetry} />}
      {onSort && sortableBelow.length > 0 && (
        <div className={styles.sortBelow} role="group" aria-label={sharedStrings.sortBy}>
          <span aria-hidden="true">{sharedStrings.sortBy}</span>
          {sortableBelow.map(column => {
            const isSorted = sort?.key === column.key;
            return (
              <button key={column.key} type="button" className={styles.sortButton} onClick={() => onSort(column.key, isSorted ? !sort.descending : false)}>
                {column.header}
                {isSorted && <span aria-hidden="true">{sort.descending ? ' \u2193' : ' \u2191'}</span>}
                {isSorted && <span className={styles.visuallyHidden}> {sort.descending ? sharedStrings.sortedDescending : sharedStrings.sortedAscending}</span>}
              </button>
            );
          })}
        </div>
      )}
      {/* Scrolls sideways on narrow screens; focusable so that the keyboard can scroll it. */}
      <div className={below.length > 0 ? `${styles.tableScroll} ${styles.withBelow}` : styles.tableScroll} role="group" aria-label={label} tabIndex={0}>
        <table className={styles.table} aria-busy={!!isLoading}>
          <caption className={styles.visuallyHidden}>{label}</caption>
          <thead>
            <tr>
              {onSelect && (
                <th scope="col" className={styles.checkCell}>
                  <RowCheckbox
                    label={sharedStrings.selectAll}
                    isChecked={selectedHere.length > 0 && selectedHere.length === pageKeys.length}
                    isMixed={selectedHere.length > 0 && selectedHere.length < pageKeys.length}
                    onChange={() => {
                      const others = (selected ?? []).filter(key => pageKeys.indexOf(key) < 0);
                      onSelect(selectedHere.length === pageKeys.length ? others : [...others, ...pageKeys]);
                    }}
                  />
                </th>
              )}
              {shown.map(column => {
                const isSorted = sort?.key === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    style={{ width: width > 0 && width < NARROW ? undefined : column.width }}
                    aria-sort={isSorted ? (sort.descending ? 'descending' : 'ascending') : undefined}
                  >
                    {column.isSortable && onSort ? (
                      <button type="button" className={styles.sortButton} onClick={() => onSort(column.key, isSorted ? !sort.descending : false)}>
                        {column.header}
                        <span aria-hidden="true">{isSorted ? (sort.descending ? ' \u2193' : ' \u2191') : ''}</span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {isFirstRead && SKELETON_ROWS.map(row => (
              <tr key={row} className={styles.skeletonRow} aria-hidden="true">
                {onSelect && <td className={styles.checkCell} />}
                {shown.map(column => <td key={column.key} className={cellClass(column)}><CellSkeleton isName={column === rowHeader} row={row} /></td>)}
              </tr>
            ))}
            {items.map((item, index) => {
              const key = getKey(item);
              const isSelected = selected ? selected.indexOf(key) >= 0 : false;
              const rowClass = [index % 2 ? styles.evenRow : '', isSelected ? styles.selectedRow : '', isHighlighted?.(item) ? styles.highlightedRow : ''].join(' ').trim();
              return (
                <React.Fragment key={key}>
                  <tr className={[rowClass, below.length > 0 ? styles.hasBelow : ''].join(' ').trim() || undefined}>
                    {onSelect && (
                      <td className={styles.checkCell}>
                        <RowCheckbox
                          label={format(sharedStrings.selectRow, getName ? getName(item) : String(key))}
                          isChecked={isSelected}
                          onChange={() => onSelect(isSelected ? (selected ?? []).filter(other => other !== key) : [...(selected ?? []), key])}
                        />
                      </td>
                    )}
                    {shown.map(column => {
                      const cell = { className: cellClass(column) };
                      return column === rowHeader
                        ? <th key={column.key} scope="row" {...cell}>{column.render(item)}</th>
                        : <td key={column.key} {...cell}>{column.render(item)}</td>;
                    })}
                  </tr>
                  {below.length > 0 && (
                    <tr className={rowClass || undefined}>
                      <td className={styles.belowCell} colSpan={shown.length + (onSelect ? 1 : 0)}>
                        <dl className={styles.below}>
                          {below.map(column => (
                            <div key={column.key}>
                              <dt>{column.header}</dt>
                              <dd>{column.render(item)}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {paging && <Paging label={label} count={items.length} isLoading={isLoading} paging={paging} />}
    </div>
  );
}

/** The way to the other pages of a list. Nothing while there is only one. */
export const Paging: React.FC<{
  label: string; count: number; isLoading?: boolean; paging: { page: number; hasNext: boolean; next: () => void; previous: () => void };
}> = ({ label, count, isLoading, paging }) => (paging.page > 1 || paging.hasNext ? (
  <nav className={styles.paging} aria-label={label}>
    <IconButton iconProps={{ iconName: 'ChevronLeft' }} ariaLabel={sharedStrings.previousPage} title={sharedStrings.previousPage}
      disabled={paging.page === 1 || isLoading} onClick={paging.previous} />
    <span aria-live="polite">
      {format(sharedStrings.pageNumber, paging.page)}, {plural(count, sharedStrings.rowShown, sharedStrings.rowsShown)}
    </span>
    <IconButton iconProps={{ iconName: 'ChevronRight' }} ariaLabel={sharedStrings.nextPage} title={sharedStrings.nextPage}
      disabled={!paging.hasNext || isLoading} onClick={paging.next} />
  </nav>
) : null);
