import * as React from 'react';
import { formatNumber } from '../../components';
import styles from './Supervisor.module.scss';

export interface ISeries<T> {
  key: string;
  header: string;
  value: (item: T) => number | undefined;
  /** Shown instead of the number. */
  text?: (item: T) => string;
}

export interface ISeriesTableProps<T> {
  /** What the figures show; read by screen readers. */
  label: string;
  rowHeader: string;
  items: readonly T[];
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  series: readonly ISeries<T>[];
  /** Extra number column before the others, for example the total. */
  total?: { header: string; value: (item: T) => number };
}

/** Figures by day, week or month. */
export function SeriesTable<T>({ label, rowHeader, items, getKey, getLabel, series, total }: ISeriesTableProps<T>): React.ReactElement {
  return (
    <div className={styles.seriesScroll} role="group" aria-label={label} tabIndex={0}>
      <table className={styles.series} aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {total && <th scope="col" className={styles.number}>{total.header}</th>}
            {series.map(one => (
              <th key={one.key} scope="col" className={styles.number}>{one.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr key={getKey(item)}>
              <th scope="row" className={styles.seriesLabel}>{getLabel(item)}</th>
              {total && <td className={styles.number}>{formatNumber(total.value(item))}</td>}
              {series.map(one => {
                const value = one.value(item);
                return (
                  <td key={one.key} className={styles.number}>
                    {one.text ? one.text(item) : value === undefined ? '-' : formatNumber(value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
