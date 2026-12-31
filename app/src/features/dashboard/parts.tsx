import * as React from 'react';
import { AsyncView, EmptyState, Section, useAsync } from '../../components';
import { requesterStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { NotificationItems } from '../notifications/NotificationItems';
import styles from './Dashboard.module.scss';

/** The newest entries of the bell for the current role. `version` reads them again. */
export const RecentActivity: React.FC<{ count: number; version?: number }> = ({ count, version }) => {
  const { services, role } = useApp();
  const latest = useAsync(async () => (await services.notifications.list(role, { pageSize: count })).items.slice(0, count), [services, role, count, version]);
  return (
    <Section icon="History" title={strings.homeActivity} commands={<RouteLink to="/notifications" className={styles.more}>{strings.showAll}</RouteLink>}>
      <AsyncView state={latest} isEmpty={items => items.length === 0} empty={<EmptyState icon="Ringer" title={strings.homeNoActivity} text={strings.homeNoActivityHint} />}>
        {items => <div className={styles.activity}><NotificationItems items={items} onChanged={latest.reload} /></div>}
      </AsyncView>
    </Section>
  );
};

/** The way of a ticket in a few numbered lines. */
export const Steps: React.FC<{ title: string; items: readonly string[] }> = ({ title, items }) => (
  <Section icon="Document" title={title}>
    <ol className={styles.steps}>{items.map(text => <li key={text}>{text}</li>)}</ol>
  </Section>
);

/** Names and values beside a ring. */
export const Facts: React.FC<{ items: readonly { label: string; value: React.ReactNode }[] }> = ({ items }) => (
  <dl className={styles.facts}>{items.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
);
