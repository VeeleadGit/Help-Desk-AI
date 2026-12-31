import { Icon } from '@fluentui/react';
import * as React from 'react';
import { RouteLink } from '../shell/router';
import styles from './components.module.scss';
import { formatNumber } from './format';

/** `isCompact`: one low line above a work list. The hints are then read by screen readers and shown as tooltips. `isStrip`: many small
 * numbers in one row, above charts. `isExplained`: with `isCompact`, the hint stands under the label. */
export const CardGrid: React.FC<{ isCompact?: boolean; isStrip?: boolean; isExplained?: boolean; children?: React.ReactNode }> = ({ isCompact, isStrip, isExplained, children }) => (
  <div className={isStrip ? `${styles.cardGrid} ${styles.cardGridCompact} ${styles.cardStrip}` : `${styles.cardGrid} ${isCompact ? styles.cardGridCompact : ''} ${isExplained ? styles.cardGridExplained : ''}`}>{children}</div>
);

export type TileTone = 'accent' | 'marker' | 'info' | 'success' | 'warning' | 'danger';
const tileClass: Record<TileTone, string> = {
  accent: '', marker: styles.tileMarker, info: styles.tileInfo, success: styles.tileSuccess, warning: styles.tileWarning, danger: styles.tileDanger
};
/** Icon on a small coloured square. Decoration: the text beside it says the same. */
export const Tile: React.FC<{ icon: string; tone?: TileTone }> = ({ icon, tone = 'accent' }) => (
  <span className={`${styles.tile} ${tileClass[tone]}`} aria-hidden="true"><Icon iconName={icon} /></span>
);

const toneClass: Record<TileTone, string> = {
  accent: '', marker: styles.cardMarker, info: styles.cardInfo, danger: styles.cardDanger, warning: styles.cardWarning, success: styles.cardSuccess
};

/** The mild background of a number, with the text colour that belongs to it. */
const tintClass: Record<TileTone, string> = {
  accent: styles.tintAccent, marker: styles.tintMarker, info: styles.tintInfo, danger: styles.tintDanger, warning: styles.tintWarning, success: styles.tintSuccess
};

/** One number with its meaning. With `to` the whole card is a link to the list behind the number. */
export const StatCard: React.FC<{
  label: string;
  value: number | string | undefined;
  hint?: string;
  tone?: TileTone;
  icon?: string;
  to?: string;
  query?: Record<string, string | undefined>;
}> = ({ label, value, hint, tone = 'accent', icon, to, query }) => {
  const content = (
    <>
      {icon && <Tile icon={icon} tone={tone} />}
      <span className={styles.cardText}>
        <span className={styles.cardValue}>{value === undefined ? '-' : typeof value === 'number' ? formatNumber(value, 1) : value}</span>
        <span className={styles.cardLabel}>{label}</span>
        {hint && <span className={styles.cardHint}>{hint}</span>}
      </span>
    </>
  );
  const className = `${styles.card} ${tintClass[tone]} ${toneClass[tone]}`;
  return to ? <RouteLink to={to} query={query} className={className} title={hint}>{content}</RouteLink> : <div className={className} title={hint}>{content}</div>;
};

/** Plain panel for content. */
export const Panel: React.FC<{ children?: React.ReactNode }> = ({ children }) => <div className={styles.panel}>{children}</div>;

export interface IValueItem {
  key: string;
  label: string;
  value: number;
  /** Shown instead of the number, for example "12 (30%)". */
  valueText?: string;
}

/** Names with one figure each as horizontal bars, for example tickets by category. The longest bar is the highest figure. */
export const ValueList: React.FC<{ label: string; items: readonly IValueItem[] }> = ({ label, items }) => {
  const most = Math.max(1, ...items.map(item => item.value));
  return (
    <table className={styles.valueList}>
      <caption className={styles.visuallyHidden}>{label}</caption>
      <tbody>
        {items.map(item => (
          <tr key={item.key} title={`${item.label}: ${item.valueText ?? formatNumber(item.value)}`}>
            <th scope="row">{item.label}</th>
            <td className={styles.valueBar} aria-hidden="true">{item.value > 0 && <span style={{ width: `${Math.max(1, (item.value / most) * 100)}%` }} />}</td>
            <td>{item.valueText ?? formatNumber(item.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/** A few short choices in one line. For more than five use a <SelectInput>. */
export function Segments<K extends string>({ label, value, options, onChange }: {
  label: string; value: K; options: readonly { key: K; text: string }[]; onChange: (key: K) => void;
}): React.ReactElement {
  return (
    <div role="group" aria-label={label} className={styles.segments}>
      {options.map(({ key, text }) => <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

/** One row of a card. With `to` the whole row is a link. */
export const Row: React.FC<{
  title: React.ReactNode; text?: React.ReactNode; icon?: React.ReactNode; to?: string; query?: Record<string, string | undefined>; isCurrent?: boolean; children?: React.ReactNode;
}> = ({ title, text, icon, to, query, isCurrent, children }) => {
  const content = (
    <>
      {icon}
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{title}</span>
        {text && <span className={styles.caption}>{text}</span>}
      </span>
      {children}
      {to && !children && <Icon iconName="ChevronRight" aria-hidden />}
    </>
  );
  return <li>{to ? <RouteLink to={to} query={query} aria-current={isCurrent ? 'page' : undefined} className={`${styles.row} ${isCurrent ? styles.rowCurrent : ''}`}>{content}</RouteLink> : <div className={styles.row}>{content}</div>}</li>;
};
export const Rows: React.FC<{ label?: string; children?: React.ReactNode }> = ({ label, children }) => <ul className={styles.rows} aria-label={label}>{children}</ul>;

/** Small line under a name. */
export const Caption: React.FC<{ children?: React.ReactNode }> = ({ children }) => <span className={styles.caption}>{children}</span>;

/** Choices of which one is on, for example the parts of a list. */
export function Chips<K extends string>({ label, value, options, onChange }: {
  label: string; value: K; options: readonly { key: K; text: string; count?: number }[]; onChange: (key: K) => void;
}): React.ReactElement {
  return (
    <div role="group" aria-label={label} className={styles.chips}>
      {options.map(({ key, text, count }) => (
        <button key={key} type="button" aria-pressed={key === value} className={`${styles.chip} ${key === value ? styles.chipOn : ''}`} onClick={() => onChange(key)}>
          {text}
          {count !== undefined && <>{' '}<span className={styles.chipCount}>{formatNumber(count)}</span></>}
        </button>
      ))}
    </div>
  );
}

/** Things that can be set up, side by side as cards: a picture, the name with its state, and a menu with all actions. */
export const ItemCards: React.FC<{ label: string; children?: React.ReactNode }> = ({ label, children }) => <ul className={styles.itemCards} aria-label={label}>{children}</ul>;

export const ItemCard: React.FC<{
  title: React.ReactNode; picture: React.ReactNode; state?: React.ReactNode; menu?: React.ReactNode; text?: string; tags?: readonly string[]; foot?: React.ReactNode; isOn?: boolean;
}> = ({ title, picture, state, menu, text, tags, foot, isOn }) => (
  <li>
    <div className={`${styles.itemCard} ${isOn ? styles.itemCardOn : ''}`}>
      <div className={styles.itemHead}>{picture}<div><strong>{title}</strong>{state}</div>{menu}</div>
      {text !== undefined && <div className={styles.itemText}>{text}</div>}
      {!!tags?.length && <div className={styles.itemTags}>{tags.map(tag => <span key={tag}>{tag}</span>)}</div>}
      {foot && <div className={styles.itemFoot}>{foot}</div>}
    </div>
  </li>
);
