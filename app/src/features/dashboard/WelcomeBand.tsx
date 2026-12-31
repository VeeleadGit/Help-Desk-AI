import * as React from 'react';
import { dayPart, firstName, Initials } from '../../components';
import { format, requesterStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Dashboard.module.scss';

/** "Good morning, Nadia", by the clock of the person. */
export function greeting(name: string, now: Date = new Date()): string {
  const part = dayPart(now);
  return format(part === 'morning' ? strings.homeMorning : part === 'afternoon' ? strings.homeAfternoon : strings.homeEvening, firstName(name));
}

/** First thing on every start page: who is signed in, what is waiting, what the page is for, and its main command. */
export const WelcomeBand: React.FC<{ summary: React.ReactNode; note: React.ReactNode; children?: React.ReactNode }> = ({ summary, note, children }) => {
  const { user: { person } } = useApp();
  return (
    <div className={styles.head}>
      <Initials name={person.name} />
      <div className={styles.person}>
        <h2>{greeting(person.name)}</h2>
        <p>{summary ?? '\u00a0'}</p>
        <p className={styles.address}>{note}</p>
      </div>
      {children && <div className={styles.commands}>{children}</div>}
    </div>
  );
};
