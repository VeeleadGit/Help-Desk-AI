import * as React from 'react';
import { sharedStrings } from '../loc';
import { Tile, type TileTone } from './Cards';
import styles from './components.module.scss';
import { formatDate, formatDateTime, formatTime } from './format';
import { Initials } from './States';

/** One state in large, for example "everything is in order". `brand` has the colours of the app, the others a mild one. */
export const Banner: React.FC<{
  tone?: 'brand' | 'success' | 'warning' | 'danger'; picture: React.ReactNode; title: string; text?: React.ReactNode; chips?: readonly string[]; actions?: React.ReactNode;
  /** Read out when it appears, for example after a check. */
  isResult?: boolean;
  /** A card of its own, with the picture above the text. */
  isTall?: boolean;
}> = ({ tone = 'brand', picture, title, text, chips = [], actions, isResult, isTall }) => {
  const toneClass = { brand: styles.bannerBrand, success: styles.bannerSuccess, warning: styles.bannerWarning, danger: styles.bannerDanger }[tone];
  return (
    <div className={`${styles.banner} ${toneClass} ${isTall ? styles.bannerTall : ''}`}>
      <span className={styles.bannerPicture} aria-hidden="true">{picture}</span>
      <div className={styles.bannerText} role={isResult ? 'status' : undefined}>
        <strong>{title}</strong>
        {text && <span>{text}</span>}
        {chips.length > 0 && <span className={styles.bannerChips}>{chips.map(chip => <span key={chip}>{chip}</span>)}</span>}
      </div>
      {actions && <div className={styles.commands}>{actions}</div>}
    </div>
  );
};

export interface IFact {
  icon: string;
  label: string;
  value: React.ReactNode;
  tone?: TileTone;
  /** Takes the whole line, for example an address. */
  isWide?: boolean;
}
/** Names and values, each with a picture. */
export const FactGrid: React.FC<{ items: readonly IFact[] }> = ({ items }) => (
  <dl className={styles.factCards}>
    {items.map(({ icon, label, value, tone = 'marker', isWide }) => (
      <div key={label} className={isWide ? styles.factWide : undefined}>
        <dt><Tile icon={icon} tone={tone} />{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

export interface IActivity {
  key: number | string;
  icon: string;
  tone?: TileTone;
  title: React.ReactNode;
  /** What it was done to, beside the title. */
  subject?: React.ReactNode;
  from?: string;
  to?: string;
  text?: string;
  who: string;
  at: string;
}
/** Longer values are data and not a word: they stand as text. */
const MAX_CHIP = 48;

/** What happened, newest first. `isByDay`: under a heading for each day. */
export const ActivityList: React.FC<{ label: string; items: readonly IActivity[]; isByDay?: boolean }> = ({ label, items, isByDay }) => {
  const days: { day: string; items: IActivity[] }[] = [];
  items.forEach(item => {
    const day = isByDay ? formatDate(item.at) : '';
    if (days.length === 0 || days[days.length - 1].day !== day) {
      days.push({ day, items: [] });
    }
    days[days.length - 1].items.push(item);
  });
  return (
    <div role="group" aria-label={label} className={styles.activity}>
      {days.map(({ day, items: list }) => (
        <React.Fragment key={day}>
          {day && <h2>{day}</h2>}
          <ol>
            {list.map(item => <li key={item.key}><Activity {...item} hasDay={!!day} /></li>)}
          </ol>
        </React.Fragment>
      ))}
    </div>
  );
};

const Activity: React.FC<IActivity & { hasDay: boolean }> = ({ icon, tone = 'marker', title, subject, from, to, text, who, at, hasDay }) => {
  const isShort = (from ?? '').length <= MAX_CHIP && (to ?? '').length <= MAX_CHIP;
  return (
    <>
      <Tile icon={icon} tone={tone} />
      <div className={styles.activityText}>
        <span><strong>{title}</strong>{subject && ' '}{subject && <span className={styles.activitySubject}>{subject}</span>}</span>
        {(from || to) && (
          <span className={isShort ? styles.activityChange : styles.caption}>
            {from && <span>{from}</span>}
            {from && to && <><span className={styles.visuallyHidden}> {sharedStrings.changedTo} </span><i aria-hidden="true">{'\u2192'}</i></>}
            {to && <span>{to}</span>}
          </span>
        )}
        {text && <span className={styles.caption}>{text}</span>}
      </div>
      <span className={styles.activityWho}>
        <Initials name={who} />
        <span>{who}<span className={styles.caption}>{hasDay ? formatTime(at) : formatDateTime(at)}</span></span>
      </span>
    </>
  );
};
