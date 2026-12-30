import * as React from 'react';
import {
  AsyncView, availabilityText, CardGrid, DefaultButton, EmptyState, formatNumber, Initials, InlineMessage, Page, Row, Rows, Section, StatCard, useAsync
} from '../../components';
import type { AgentAvailability } from '../../domain';
import { format, sharedStrings, supervisorStrings as text } from '../../loc';
import type { IAgentNumbers } from '../../rules';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { WorkList } from '../agent/WorkList';
import { useAutoRefresh } from '../ticketDetail';
import styles from './Supervisor.module.scss';

const TEAM_ROWS = 8;
const MAX_ESCALATED = 50;

/** `/dashboard` for supervisors: what needs a decision now, and who has room for more work. */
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
  const refresh = React.useCallback(() => {
    reports.refresh();
    [main, waiting, problems].forEach(part => part.reload());
  }, [main, waiting, problems, reports]);
  useAutoRefresh({ ...main, reload: refresh });

  const numbers = main.data?.numbers;
  const todo = numbers && numbers.bySla.Breached + numbers.unassigned + (waiting.data ?? 0) + (main.data?.escalated ?? 0);
  return (
    <Page isWelcome title={text.dashboardTitle} subtitle={todo === undefined ? undefined : todo === 0 ? text.todayNothing : todo === 1 ? text.todayOne : format(text.todayMany, todo)}
      commands={
        <DefaultButton iconProps={{ iconName: 'Refresh' }} text={sharedStrings.refresh} disabled={main.isLoading} onClick={refresh} />
      }>
      {!!problems.data?.length && (
        <InlineMessage kind="warning">
          {format(text.settingsProblem, problems.data.join(', '))} <RouteLink to="/configuration" className={styles.link}>{text.settingsProblemLink}</RouteLink>
        </InlineMessage>
      )}
      <AsyncView state={main}>
        {data => (
          <>
            {!data.isComplete && <InlineMessage kind="warning">{text.incomplete}</InlineMessage>}
            <CardGrid isCompact>
              <StatCard icon="Clock" label={text.cardOverdue} value={data.numbers.bySla.Breached} hint={data.numbers.bySla.Breached > 0 ? text.cardOverdueSome : text.overdueNone}
                tone={data.numbers.bySla.Breached > 0 ? 'danger' : 'success'} to="/tickets" query={{ queue: 'breached' }} />
              <StatCard icon="AddFriend" tone={data.numbers.unassigned > 0 ? 'warning' : 'success'} label={text.cardUnassigned} value={data.numbers.unassigned} hint={data.numbers.unassigned > 0 ? text.cardUnassignedSome : text.cardUnassignedNone}
                 to="/tickets" query={{ queue: 'unassigned' }} />
              <StatCard icon="Clock" label={text.cardDueSoon} value={data.numbers.bySla.AtRisk} hint={text.dueSoonHint} tone={data.numbers.bySla.AtRisk > 0 ? 'warning' : 'success'}
                to="/due-dates" query={{ tab: 'soon' }} />
              <StatCard icon="Ticket" label={text.cardOpen} value={data.numbers.open} hint={format(text.cardOpenHint, data.numbers.createdInRange)} to="/tickets" query={{ queue: 'open' }} />
            </CardGrid>
            <div className={styles.teamLayout}>
              <Team agents={data.agents} />
                <div>
                <WorkList label={text.firstTitle} tabs={[
                  { key: 'first', label: text.firstTitle, rows: data.urgent, queue: 'breached', to: '/due-dates' },
                  { key: 'unassigned', label: text.cardUnassigned, count: data.numbers.unassigned, queue: 'unassigned', to: '/tickets', query: { queue: 'unassigned' } },
                  { key: 'open', label: text.cardOpen, count: data.numbers.open, queue: 'open', to: '/tickets', query: { queue: 'open' } }
                ]} />
                  <Section title={text.alsoTitle}>
                    <div className={styles.twoColumns}><Rows label={text.alsoTitle}>
                      <Row to="/tickets" query={{ queue: 'open' }} title={text.firstReplyLate} text={text.firstReplyLateHint}><strong>{formatNumber(data.numbers.firstReplyLate)}</strong></Row>
                      <Row to="/due-dates" query={{ tab: 'soon' }} title={text.cardDueSoon} text={text.dueSoonHint}><strong>{formatNumber(data.numbers.bySla.AtRisk)}</strong></Row>
                      <Row to="/tickets" query={{ queue: 'open', status: 'Escalated' }} title={text.cardEscalated} text={text.escalatedHint}><strong>{formatNumber(data.numbers.byStatus.Escalated)}</strong></Row>
                      <Row to="/due-dates" query={{ tab: 'waiting' }} title={text.cardWaiting} text={text.waitingShort}>
                        <strong>{waiting.data === undefined ? '-' : formatNumber(waiting.data)}</strong>
                      </Row>
                    </Rows></div>
                  </Section>
                </div>
            </div>
          </>
        )}
      </AsyncView>
    </Page>
  );
};
export default TodayScreen;

const STATES: readonly AgentAvailability[] = ['Available', 'Busy', 'Unavailable'];
const dotClass = (availability: string): string => (availability === 'Available' ? styles.dotOn : availability === 'Busy' ? styles.dotBusy : styles.dotOff);

/** Who is working now: how many in each state, and for each person the state and the open tickets. */
const Team: React.FC<{ agents: readonly IAgentNumbers[] }> = ({ agents }) => {
  const order = [...agents].sort((a, b) => STATES.indexOf(a.agent.availability as AgentAvailability) - STATES.indexOf(b.agent.availability as AgentAvailability) || b.open - a.open);
  return (
    <Section title={text.activityTitle} commands={<RouteLink to="/analytics" query={{ tab: 'agents' }} className={styles.link}>{text.teamAll}</RouteLink>}>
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
