import * as React from 'react';
import {
  AsyncView, availabilityText, CardGrid, ChartRow, DefaultButton, Donut, EmptyState, formatDuration, formatNumber, formatPercent, Initials, InlineMessage, Page, Ring, Row, Rows,
  Section, StatCard, statusText, useAsync
} from '../../components';
import { type AgentAvailability, OPEN_STATUSES } from '../../domain';
import { agentStrings, format, sharedStrings, supervisorStrings as text } from '../../loc';
import type { IAgentNumbers, IDashboardNumbers } from '../../rules';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { WorkList } from '../agent/WorkList';
import dashboard from '../dashboard/Dashboard.module.scss';
import { Facts, RecentActivity } from '../dashboard/parts';
import { WelcomeBand } from '../dashboard/WelcomeBand';
import { useAutoRefresh } from '../ticketDetail';
import { ActivityTable } from './ActivityTable';
import { scoreText } from './agentColumns';
import styles from './Supervisor.module.scss';

const TEAM_ROWS = 8;
const MAX_ESCALATED = 50;
const LATEST = 4;

/** `/dashboard` for supervisors: what needs a decision now, the figures of the team, and who has room for more work. */
const TodayScreen: React.FC = () => {
  const { services } = useApp();
  const { configuration, reports, tickets } = services;
  const main = useAsync(async () => {
    const week = await reports.getPeriod('thisWeek');
    const [numbers, agents, breaches] = await Promise.all([reports.getDashboard(week), reports.getAgentNumbers(week), reports.getBreaches()]);
    // An escalated ticket got a new due date, so it is seldom late. It still needs a decision first.
    const escalated = numbers.data.byStatus.Escalated > 0
      ? (await tickets.query({ statuses: ['Escalated'], isLinked: false, sortBy: 'dueAt', pageSize: MAX_ESCALATED })).items : [];
    const sla = await tickets.getSlaMap(escalated);
    const isEscalated = (id: number): boolean => escalated.some(ticket => ticket.id === id);
    return {
      numbers: numbers.data, urgent: [...escalated.map(ticket => ({ ticket, sla: sla[ticket.id] })), ...breaches.data.filter(({ ticket }) => !isEscalated(ticket.id))],
      escalated: escalated.filter(ticket => ticket.assignedAgent && sla[ticket.id]?.state !== 'Breached').length, isComplete: numbers.isComplete && breaches.isComplete,
      agents: agents.data.filter(({ agent }) => agent.isActive).sort((a, b) => b.loadPercent - a.loadPercent || b.open - a.open)
    };
  }, [reports, tickets]);
  // These parts stand alone: when one cannot be read, the rest of the page still works.
  const waiting = useAsync(async () => (await tickets.listStalePending()).length, [tickets]);
  const problems = useAsync(() => configuration.getInvalidKeys(), [configuration]);
  const [version, setVersion] = React.useState(0);
  const refresh = React.useCallback(() => {
    reports.refresh();
    setVersion(value => value + 1);
    [main, waiting, problems].forEach(part => part.reload());
  }, [main, waiting, problems, reports]);
  useAutoRefresh({ ...main, reload: refresh });

  const numbers = main.data?.numbers;
  const todo = numbers && numbers.bySla.Breached + numbers.unassigned + (waiting.data ?? 0) + (main.data?.escalated ?? 0);
  return (
    <Page isTitleHidden title={text.dashboardTitle}>
      <WelcomeBand note={text.dashboardNote} summary={todo === undefined ? undefined : todo === 0 ? text.todayNothing : todo === 1 ? text.todayOne : format(text.todayMany, todo)}>
        <DefaultButton iconProps={{ iconName: 'Refresh' }} text={sharedStrings.refresh} disabled={main.isLoading} onClick={refresh} />
      </WelcomeBand>
      {!!problems.data?.length && (
        <InlineMessage kind="warning">
          {format(text.settingsProblem, problems.data.join(', '))} <RouteLink to="/configuration" className={styles.link}>{text.settingsProblemLink}</RouteLink>
        </InlineMessage>
      )}
      <AsyncView state={main}>
        {data => (
          <>
            {!data.isComplete && <InlineMessage kind="warning">{text.incomplete}</InlineMessage>}
            <CardGrid isCompact isExplained>
              <StatCard icon="Clock" label={text.cardOverdue} value={data.numbers.bySla.Breached} hint={data.numbers.bySla.Breached > 0 ? text.cardOverdueSome : text.overdueNone}
                tone={data.numbers.bySla.Breached > 0 ? 'danger' : 'success'} to="/tickets" query={{ queue: 'breached' }} />
              <StatCard icon="AddFriend" tone={data.numbers.unassigned > 0 ? 'warning' : 'success'} label={text.cardUnassigned} value={data.numbers.unassigned} hint={data.numbers.unassigned > 0 ? text.cardUnassignedSome : text.cardUnassignedNone}
                 to="/tickets" query={{ queue: 'unassigned' }} />
              <StatCard icon="Clock" label={text.cardDueSoon} value={data.numbers.bySla.AtRisk} hint={text.dueSoonHint} tone={data.numbers.bySla.AtRisk > 0 ? 'warning' : 'success'}
                to="/due-dates" query={{ tab: 'soon' }} />
              <StatCard icon="Ticket" label={text.cardOpen} value={data.numbers.open} hint={format(text.cardOpenHint, data.numbers.createdInRange)} to="/tickets" query={{ queue: 'open' }} />
            </CardGrid>
            <Charts numbers={data.numbers} version={version} />
            <div className={styles.teamLayout}>
              <div>
                <Team agents={data.agents} />
              </div>
              <div>
                <WorkList label={text.firstTitle} tabs={[
                  { key: 'first', label: text.firstTitle, rows: data.urgent, queue: 'breached', to: '/due-dates', empty: { title: text.firstNone, text: text.firstNoneHint } },
                  { key: 'unassigned', label: text.cardUnassigned, count: data.numbers.unassigned, queue: 'unassigned', to: '/tickets', query: { queue: 'unassigned' },
                    empty: { title: text.freeNone, text: text.freeNoneHint } },
                  { key: 'open', label: text.cardOpen, count: data.numbers.open, queue: 'open', to: '/tickets', query: { queue: 'open' }, empty: { title: text.openNone, text: text.openNoneHint } }
                ]} />
              </div>
            </div>
            <div className={dashboard.halves}>
              <Section icon="Warning" title={text.alsoTitle}>
                <Rows label={text.alsoTitle}>
                  <Row to="/tickets" query={{ queue: 'open' }} title={text.firstReplyLate} text={text.firstReplyLateHint}><strong>{formatNumber(data.numbers.firstReplyLate)}</strong></Row>
                  <Row to="/due-dates" query={{ tab: 'soon' }} title={text.cardDueSoon} text={text.dueSoonHint}><strong>{formatNumber(data.numbers.bySla.AtRisk)}</strong></Row>
                  <Row to="/tickets" query={{ queue: 'open', status: 'Escalated' }} title={text.cardEscalated} text={text.escalatedHint}><strong>{formatNumber(data.numbers.byStatus.Escalated)}</strong></Row>
                  <Row to="/due-dates" query={{ tab: 'waiting' }} title={text.cardWaiting} text={text.waitingShort}>
                    <strong>{waiting.data === undefined ? '-' : formatNumber(waiting.data)}</strong>
                  </Row>
                </Rows>
              </Section>
              <RecentActivity count={LATEST} version={version} />
            </div>
          </>
        )}
      </AsyncView>
    </Page>
  );
};
export default TodayScreen;

/** Three questions about the team: how much comes and goes, where the open tickets stand, and are they done in time. */
const Charts: React.FC<{ numbers: IDashboardNumbers; version: number }> = ({ numbers, version }) => {
  const { reports } = useApp().services;
  // Each of these stands alone, like the parts above.
  const trend = useAsync(async () => (await reports.getActivity(await reports.getLastSevenDays())).data, [reports, version]);
  const month = useAsync(async () => (await reports.getAnalytics(await reports.getPeriod('thisMonth'))).data, [reports, version]);
  return (
    <ChartRow>
      <Section icon="BarChart4" title={text.chartTrend} subtitle={text.chartTrendHint}>
        <AsyncView state={trend}>{days => <ActivityTable days={days} label={text.chartTrend} step="day" />}</AsyncView>
      </Section>
      <Section icon="Ticket" title={text.chartStatus} subtitle={text.chartStatusHint}>
        <Donut label={text.chartStatus} unit={text.chartUnit} items={OPEN_STATUSES.map(status => ({
          key: status, label: statusText(status), value: numbers.byStatus[status], to: '/tickets', query: { queue: 'open', status }
        }))} />
      </Section>
      <Section icon="Clock" title={text.chartSla} subtitle={text.chartSlaHint} commands={<RouteLink to="/analytics" className={dashboard.more}>{text.teamAll}</RouteLink>}>
        <AsyncView state={month}>
          {data => (data.slaMetPercent === undefined ? <EmptyState icon="Clock" title={text.chartNone} text="" /> : (
            <Ring value={data.slaMetPercent} label={text.metDueDate}>
              <Facts items={[
                { label: text.chartFirstReply, value: formatPercent(data.firstReplyMetPercent) },
                { label: agentStrings.insightTat, value: formatDuration(data.averageResolutionMinutes) },
                { label: text.averageScore, value: scoreText(data.satisfaction.average) }
              ]} />
            </Ring>
          ))}
        </AsyncView>
      </Section>
    </ChartRow>
  );
};

const STATES: readonly AgentAvailability[] = ['Available', 'Busy', 'Unavailable'];
const dotClass = (availability: string): string => (availability === 'Available' ? styles.dotOn : availability === 'Busy' ? styles.dotBusy : styles.dotOff);

/** Who is working now: how many in each state, and for each person the state and the open tickets. */
const Team: React.FC<{ agents: readonly IAgentNumbers[] }> = ({ agents }) => {
  const order = [...agents].sort((a, b) => STATES.indexOf(a.agent.availability as AgentAvailability) - STATES.indexOf(b.agent.availability as AgentAvailability) || b.open - a.open);
  return (
    <Section icon="People" title={text.activityTitle} commands={<RouteLink to="/analytics" query={{ tab: 'agents' }} className={styles.link}>{text.teamAll}</RouteLink>}>
      {agents.length === 0 ? <EmptyState icon="People" title={text.noAgents} text={text.noAgentsHint} /> : (
        <>
          <ul className={styles.teamStates}>
            {STATES.map(state => (
              <li key={state}><strong>{formatNumber(agents.filter(({ agent }) => agent.availability === state).length)}</strong><span><i className={dotClass(state)} />{availabilityText(state)}</span></li>
            ))}
          </ul>
          <ul className={styles.teamList} aria-label={text.activityTitle}>
            {order.slice(0, TEAM_ROWS).map(({ agent, open, maxOpen, loadPercent }) => (
              <li key={agent.person.email}>
                <RouteLink to="/reports" query={{ agent: String(agent.person.id) }}>
                  <span className={styles.teamFace}><Initials name={agent.person.name} /><i className={dotClass(agent.availability)} /></span>
                  <span className={styles.teamName}><strong>{agent.person.name}</strong><span>{availabilityText(agent.availability as AgentAvailability)}</span></span>
                  <span className={styles.teamLoad}>
                    <span><strong>{formatNumber(open)}</strong> {format(text.teamOf, formatNumber(maxOpen))}</span>
                    <span className={styles.meter} aria-hidden="true"><span className={`${styles.meterFill} ${loadPercent >= 100 ? styles.meterFull : ''}`} style={{ width: `${Math.min(100, loadPercent)}%` }} /></span>
                  </span>
                </RouteLink>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
};
