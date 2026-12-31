import * as React from 'react';
import {
  ActivityList, AsyncView, Caption, CardGrid, DefaultButton, EmptyState, formatNumber, Loading, Page, PrimaryButton, Ring, Row, Rows, Section, StatCard, TabbedCard, Tile,
  type TileTone, useAsync
} from '../../components';
import type { IAuditEntry } from '../../domain';
import { adminStrings as strings, configurationStrings, format, sharedStrings, shellStrings, supervisorStrings } from '../../loc';
import type { AccessGroup } from '../../provisioning/contracts';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import { ActivityTable } from '../supervisor/ActivityTable';
import styles from './Admin.module.scss';
import { GROUP_LOOKS, GROUPS } from './groups';

const CHANGES = 6;
/** Days of the chart. */
const DAYS = 14;
/** Newest faults that are counted; more are shown as "20+". */
const FAULTS = 20;
type Part = 'tasks' | 'changes';

interface ITask {
  key: string;
  icon: string;
  title: string;
  text: string;
  to: string;
  query?: Record<string, string>;
}

/** The other pages of a site owner, one click away. */
const AREAS: readonly { to: string; query?: Record<string, string>; icon: string; tone: TileTone; title: () => string }[] = [
  { to: '/configuration', query: { tab: 'branding' }, icon: 'Color', tone: 'warning', title: () => shellStrings.menuLook }, { to: '/setup', icon: 'Health', tone: 'success', title: () => shellStrings.menuCheck },
  { to: '/errors', icon: 'Warning', tone: 'danger', title: () => shellStrings.menuErrors }, { to: '/audit', icon: 'History', tone: 'marker', title: () => shellStrings.menuHistory }
];

const iconOfChange = ({ title }: IAuditEntry): string => (/agent/i.test(title) ? 'People' : /categor/i.test(title) ? 'Tag' : /sla|holiday/i.test(title) ? 'Clock' : 'Settings');

/** Settings are stored under short keys and as data. Both are for the history, not for a glance. */
function changeOf({ action, title, newValue, oldValue }: IAuditEntry): string {
  const subject = title.indexOf(`${action}: `) === 0 ? title.slice(action.length + 2) : title;
  const names = configurationStrings as Readonly<Record<string, string | undefined>>;
  const name = names[`setting_${subject}`] ?? subject;
  const value = newValue || oldValue || '';
  return value && value.length <= 40 && !/[[{]/.test(value) ? format(action === 'Config Deleted' ? strings.changeRemoved : strings.changeText, name, value) : name;
}

/** `/admin`: the start page of site owners. Is everything in order, and what is left to do? */
const OverviewScreen: React.FC = () => {
  const { provisioner, services } = useApp();
  const { navigate } = useRouter();
  const { audit, configuration, errors, reports } = services;
  // Every part stands alone: one that cannot be read does not hide the others.
  const people = useAsync(() => provisioner.members.list(), [provisioner]);
  const state = useAsync(() => provisioner.getState(), [provisioner]);
  React.useEffect(() => {
    errors.cleanUp().catch(() => undefined);
  }, [errors]);
  const work = useAsync(async () => {
    const range = await reports.getPeriod('thisMonth');
    const end = Math.min(Date.now(), range.to ? Date.parse(range.to) : Infinity);
    const last = { from: new Date(end - DAYS * 86400000).toISOString(), to: new Date(end).toISOString() };
    const [now, analytics, activity] = await Promise.all([reports.getDashboard(range), reports.getAnalytics(range), reports.getActivity(last)]);
    return { now: now.data, slaMet: analytics.data.slaMetPercent, activity: activity.data };
  }, [reports]);
  const faults = useAsync(async () => (await errors.query({ pageSize: FAULTS })).items.length, [errors]);
  const mail = useAsync(async () => (await configuration.get('notification_rules')).sendEmail, [configuration]);
  const problems = useAsync(() => configuration.getInvalidKeys(), [configuration]);
  const changes = useAsync(async () => (await audit.query({ actions: [...audit.configActions], pageSize: CHANGES })).items, [audit]);

  const team = people.data && new Set([...people.data.supervisor, ...people.data.agent].map(({ id }) => id)).size;
  const isInOrder = state.data === 'ready';
  const tasks: ITask[] = [
    ...(state.data && !isInOrder ? [{ key: 'update', icon: 'Refresh', title: strings.taskUpdate, text: strings.taskUpdateText, to: '/setup' }] : []),
    ...(problems.data?.length ? [{ key: 'settings', icon: 'Settings', title: strings.taskSettings, text: strings.taskSettingsText, to: '/configuration' }] : []),
    ...(people.data && people.data.agent.length === 0 ? [{ key: 'agents', icon: 'AddFriend', title: strings.taskAgents, text: strings.taskAgentsText, to: '/people', query: { role: 'agent' } }] : []),
    ...(people.data && people.data.requester.length === 0 ? [{ key: 'employees', icon: 'People', title: strings.taskEmployees, text: strings.taskEmployeesText, to: '/people', query: { role: 'requester' } }] : [])
  ];
  const isKnown = !!people.data && !!state.data && !!problems.data;

  const [chosen, setChosen] = React.useState<Part | undefined>();
  // Without open work the latest changes are the more useful list.
  const part = chosen ?? (isKnown && tasks.length === 0 ? 'changes' : 'tasks');
  const everyone = !!people.data?.requester.some(({ kind }) => kind === 'everyone');
  const countOf = (group: AccessGroup): string => (!people.data ? '-' : group === 'requester' && everyone ? strings.countAll : formatNumber(people.data[group].length));

  /** The state of each area, so that its page is opened only when there is a reason. */
  const states: Readonly<Record<string, string | undefined>> = {
    '/configuration': mail.data === undefined ? undefined : mail.data ? strings.areaMailOn : strings.areaMailOff,
    '/setup': state.data && (isInOrder ? strings.dataOk : strings.dataUpdate),
    '/errors': faults.data === undefined ? undefined : faults.data === 0 ? strings.areaNone : `${faults.data}${faults.data === FAULTS ? '+' : ''}`
  };

  return (
    <Page isWelcome icon="Dashboard" title={strings.overviewTitle} subtitle={!isKnown ? undefined : tasks.length === 0 ? strings.overviewNothing : tasks.length === 1 ? strings.overviewOne : format(strings.overviewMany, tasks.length)}
      commands={<PrimaryButton iconProps={{ iconName: 'Add' }} text={strings.addPeople} onClick={() => navigate('/people')} />}>
      <CardGrid isCompact>
        <StatCard icon="People" label={strings.cardTeam} value={team} to="/people"
          hint={people.data ? format(strings.cardTeamHint, people.data.admin.length, people.data.supervisor.length, people.data.agent.length) : people.error && sharedStrings.errorUnexpected} />
        <StatCard icon="Ticket" tone="marker" label={strings.cardNew} value={work.data?.now.createdInRange} hint={strings.cardMonth} to="/analytics" />
        <StatCard icon="Accept" tone="info" label={strings.cardDone} value={work.data?.now.resolvedInRange} hint={strings.cardMonth} to="/analytics" />
        <StatCard icon="Health" tone={!state.data || isInOrder ? 'success' : 'warning'} label={strings.cardData} value={!state.data ? undefined : isInOrder ? strings.dataOk : strings.dataUpdate}
          hint={strings.cardDataHint} to="/setup" />
      </CardGrid>
      <div className={styles.overview}>
        <Section icon="BarChartVertical" title={strings.activityTitle} subtitle={strings.activityText} commands={<RouteLink to="/analytics" className={styles.link}>{strings.activityAll}</RouteLink>}>
          <AsyncView state={work} isEmpty={({ activity }) => !activity.some(day => day.created + day.resolved > 0)} empty={<EmptyState icon="BarChartVertical" title={supervisorStrings.activityNone} />}>
            {({ activity }) => <ActivityTable days={activity} label={strings.activityTitle} step="day" />}
          </AsyncView>
        </Section>
        <Section icon="Clock" tone="success" title={strings.serviceTitle} subtitle={strings.serviceText}>
          <AsyncView state={work}>
            {({ now, slaMet }) => (
              <>
                <div className={styles.serviceRing}><Ring value={slaMet} label={supervisorStrings.metDueDate} /></div>
                <ul className={styles.numbers} aria-label={strings.serviceTitle}>
                  {([['open', now.open, 'info'], ['unassigned', now.unassigned, 'warning'], ['overdue', now.bySla.Breached, 'danger']] as const).map(([queue, value, tone]) => (
                    <li key={queue}><RouteLink to="/tickets" query={{ queue: queue === 'overdue' ? 'attention' : queue }} data-tone={tone}><b>{formatNumber(value)}</b>{strings[`number_${queue}`]}</RouteLink></li>
                  ))}
                </ul>
              </>
            )}
          </AsyncView>
        </Section>
        <TabbedCard<Part> label={strings.overviewTitle} value={part} onChange={setChosen} tabs={[
          { key: 'tasks', text: strings.tasksTitle, count: isKnown ? tasks.length : undefined }, { key: 'changes', text: strings.changesTitle }
        ]} link={part === 'changes' && <RouteLink to="/audit" query={{ source: 'configuration' }}>{strings.changesAll}</RouteLink>}>
          {part === 'tasks' ? (!isKnown ? <Loading /> : tasks.length === 0 ? <EmptyState icon="Completed" title={strings.tasksNone} text=" " /> : (
            <ul className={styles.tasks} aria-label={strings.tasksTitle}>
              {tasks.map(task => (
                <li key={task.key}>
                  <Tile icon={task.icon} tone="warning" />
                  <div><strong>{task.title}</strong><Caption>{task.text}</Caption></div>
                  <DefaultButton text={strings.taskOpen} ariaLabel={format(strings.taskOpenOf, task.title)} onClick={() => navigate(task.to, { query: task.query })} />
                </li>
              ))}
            </ul>
          )) : (
            <AsyncView state={changes} isEmpty={items => items.length === 0} empty={<EmptyState icon="History" title={strings.changesNone} text=" " />}>
              {items => <ActivityList label={strings.changesTitle} items={items.map(entry => ({ key: entry.id, icon: iconOfChange(entry), title: changeOf(entry), who: entry.by.name, at: entry.at }))} />}
            </AsyncView>
          )}
        </TabbedCard>
          <Section icon="People" title={strings.peopleTitle}>
            <Rows label={strings.peopleTitle}>
              {GROUPS.map(group => (
                <Row key={group} to="/people" query={{ role: group }} icon={<Tile icon={GROUP_LOOKS[group][0]} tone={GROUP_LOOKS[group][1]} />} title={strings[`role_${group}`]} text={strings[`roleText_${group}`]}>
                  <strong>{countOf(group)}</strong>
                </Row>
              ))}
            </Rows>
          </Section>
          <Section icon="Settings" title={strings.areasTitle}>
            <ul className={styles.areas}>
              {AREAS.map(({ to, query, icon, tone, title }) => (
                <li key={to}><RouteLink to={to} query={query}><Tile icon={icon} tone={tone} /><span>{title()}<Caption>{states[to] ?? strings.areaOpen}</Caption></span></RouteLink></li>
              ))}
            </ul>
          </Section>
      </div>
    </Page>
  );
};
export default OverviewScreen;
