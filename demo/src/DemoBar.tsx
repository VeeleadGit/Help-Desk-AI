import * as React from 'react';
import type { ISeedPerson } from '../../app/src/data/memory';
import styles from './demo.module.scss';
import type { IDemoOptions } from './options';
import { texts } from './texts';

interface IDemoBarProps {
  options: IDemoOptions;
  people: ISeedPerson[];
  now: Date;
  message: string;
  onChange: (change: Partial<IDemoOptions>) => void;
  onSkip: (hours: number) => void;
  onReset: () => void;
}

/** Controls of the demo, above the app and clearly not a part of it. */
export const DemoBar: React.FC<IDemoBarProps> = ({ options, people, now, message, onChange, onSkip, onReset }) => {
  const choice = <K extends 'theme' | 'language' | 'site' | 'ai' | 'network'>(key: K, label: string, values: Record<IDemoOptions[K], string>): React.ReactElement => (
    <label>
      {label}
      <select data-demo={key} value={options[key]} onChange={event => onChange({ [key]: event.target.value })}>
        {(Object.keys(values) as IDemoOptions[K][]).map(value => <option key={value} value={value}>{values[value]}</option>)}
      </select>
    </label>
  );
  return (
    <section className={styles.bar} aria-label={texts.region}>
      <label>
        {texts.person}
        <select data-demo="person" value={options.personId} onChange={event => onChange({ personId: Number(event.target.value) })}>
          {groupPeople(people).map(([label, members]) => (
            <optgroup key={label} label={label}>
              {members.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p className={styles.banner}>{texts.banner}</p>
      <details>
        <summary>{texts.settings}</summary>
        <div className={styles.controls}>
          {choice('theme', texts.theme, texts.themes)}
          {choice('language', texts.language, texts.languages)}
          {choice('network', texts.network, texts.networks)}
          {choice('site', `${texts.start} *`, texts.starts)}
          {choice('ai', `${texts.ai} *`, texts.aiStates)}
          <div className={styles.clock}>
            <span>{texts.clock}: <time dateTime={now.toISOString()}>{now.toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time></span>
            <button type="button" onClick={() => onSkip(1)}>{texts.addHour}</button>
            <button type="button" onClick={() => onSkip(24)}>{texts.addDay}</button>
          </div>
          <button type="button" data-demo="reset" onClick={onReset}>{texts.reset}</button>
          <p className={styles.message}>{texts.resetHint}</p>
        </div>
      </details>
      <p className={styles.message} role="status">{message}</p>
    </section>
  );
};

function groupPeople(people: ISeedPerson[]): [string, ISeedPerson[]][] {
  const nameOf = ({ roles, isSiteOwner }: ISeedPerson): string => {
    if (isSiteOwner) return texts.owners;
    if (roles.includes('supervisor')) return texts.supervisors;
    if (roles.includes('agent')) return texts.agents;
    return roles.length > 0 ? texts.requesters : texts.others;
  };
  return [texts.requesters, texts.agents, texts.supervisors, texts.owners, texts.others]
    .map((label): [string, ISeedPerson[]] => [label, people.filter(person => nameOf(person) === label)]);
}
