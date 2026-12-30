import * as React from 'react';
import {
  AsyncView, CardGrid, ChartGrid, EmptyState, formatDate, formatDuration, formatPercent, IconButton, InlineMessage, Page, priorityText, Ring, Section, Segments, StatCard, useAsync, ValueList
} from '../../components';
import { TICKET_PRIORITIES } from '../../domain';
import { agentStrings as strings, format, sharedStrings, supervisorStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { ActivityTable } from '../supervisor/ActivityTable';
import { scoreText } from '../supervisor/agentColumns';
import { PeriodFilter } from '../supervisor/PeriodFilter';
import type { PeriodKey } from '../supervisor/periods';
import { usePeriod, useReport } from '../supervisor/useFilters';
import styles from './Agent.module.scss';

const FEEDBACK_SHOWN = 5;
const PERIODS: readonly PeriodKey[] = ['today', 'last7Days', 'last30Days', 'thisMonth', 'custom'];

/** `/reports` for agents: the figures of the person, for a period. */
const ReportsScreen: React.FC = () => {
  const { services, user } = useApp();
  const { reports } = services;
  const { email } = user.person;
  const period = usePeriod(PERIODS, 'last30Days');
  const report = useReport(async range => {
    const [own, analytics, activity] = await Promise.all([reports.getOwnInsights(range), reports.getAnalytics(range, email), reports.getActivity(range, email)]);
    return {
      data: { own: own.data, analytics: analytics.data, activity: activity.data }, isComplete: own.isComplete && analytics.isComplete && activity.isComplete, readAt: own.readAt
    };
  }, period, [email]);
  const [view, setView] = React.useState<'charts' | 'feedback'>('charts');
  return (
    <Page isFill title={strings.reportsTitle} subtitle={strings.insightsHint} commands={
      <>
        <Segments label={strings.insightView} value={view} onChange={setView} options={[{ key: 'charts', text: strings.insightCharts }, { key: 'feedback', text: strings.reportFeedback }]} />
        <PeriodFilter period={period} />
        <IconButton iconProps={{ iconName: 'Refresh' }} title={sharedStrings.refresh} ariaLabel={sharedStrings.refresh} disabled={report.isLoading} onClick={report.refresh} />
      </>
    }>
      <AsyncView state={report} shape="page">
        {({ data: { own, analytics, activity }, isComplete, readAt }) => (
          <>
            {!isComplete && <InlineMessage kind="warning">{strings.incomplete}</InlineMessage>}
            <CardGrid isStrip>
              <StatCard tone="info" label={strings.insightOpen} value={own.open} hint={strings.insightNow} to="/tickets" query={{ queue: 'mine' }} />
              <StatCard label={strings.insightOverdue} value={own.overdue} hint={strings.insightNow} tone={own.overdue > 0 ? 'danger' : 'success'} to="/tickets" query={{ queue: 'attention' }} />
              <StatCard tone="success" label={strings.insightResolved} value={own.resolved} hint={strings.insightPeriod} to="/tickets" query={{ queue: 'resolved' }} />
              <StatCard tone="marker" label={strings.insightTat} value={formatDuration(own.averageTatMinutes)} hint={strings.insightPeriod} />
              <StatCard tone="success" label={strings.insightWithin} value={own.withinTat} hint={strings.insightPeriod} />
              <StatCard label={strings.insightOut} value={own.outOfTat} hint={strings.insightPeriod} tone={own.outOfTat > 0 ? 'danger' : 'success'} />
              <StatCard tone="info" label={strings.insightCompliance} value={formatPercent(own.slaMetPercent)} hint={strings.insightPeriod} />
              <StatCard tone="marker" label={supervisorStrings.averageScore} value={scoreText(analytics.satisfaction.average)} hint={strings.insightPeriod} />
            </CardGrid>
            {view === 'feedback' ? <Section title={strings.reportFeedback}><Feedback version={readAt} /></Section> : (
              <ChartGrid>
                <Section title={strings.insightActivity}><ActivityTable days={activity} /></Section>
                <Section title={supervisorStrings.compliance}>
                  <Ring value={own.slaMetPercent} label={supervisorStrings.metDueDate}>
                    <ValueList label={supervisorStrings.compliance} items={[
                      { key: 'within', label: strings.insightWithin, value: own.withinTat }, { key: 'out', label: strings.insightOut, value: own.outOfTat }
                    ]} />
                  </Ring>
                </Section>
                <Section title={strings.reportCategory}>
                  {analytics.byCategory.length === 0 ? <EmptyState title={strings.reportNone} text="" /> : (
                    <ValueList label={strings.reportCategory} items={analytics.byCategory.map(item => ({ key: item.key, label: item.key || strings.reportNoCategory, value: item.count }))} />
                  )}
                </Section>
                <Section title={strings.reportPriority}>
                  <ValueList label={strings.reportPriority} items={TICKET_PRIORITIES.map(key => ({
                    key, label: priorityText(key), value: analytics.byPriority.find(item => item.key === key)?.count ?? 0
                  }))} />
                </Section>
              </ChartGrid>
            )}
          </>
        )}
      </AsyncView>
    </Page>
  );
};
export default ReportsScreen;

/** The latest scores and comments on tickets of this agent, linked tickets included. */
const Feedback: React.FC<{ version: string }> = ({ version }) => {
  const { services, user } = useApp();
  const feedback = useAsync(async () => {
    const { items } = await services.tickets.query({ assignedTo: user.person.email, statuses: ['Resolved', 'Closed', 'Merged'], pageSize: 200 });
    return items.filter(ticket => !!ticket.satisfactionScore || !!ticket.satisfactionComment)
      .sort((a, b) => Date.parse(b.closedAt ?? b.modifiedAt) - Date.parse(a.closedAt ?? a.modifiedAt)).slice(0, FEEDBACK_SHOWN);
  }, [services, version]);
  return (
    <AsyncView state={feedback} isEmpty={items => items.length === 0} empty={<p>{strings.reportFeedbackNone}</p>}>
      {items => (
        <ul className={styles.feedback}>
          {items.map(ticket => (
            <li key={ticket.id}>
              <RouteLink to={`/tickets/${ticket.id}`}>{ticket.number}</RouteLink>
              {!!ticket.satisfactionScore && ` ${format(strings.reportScore, ticket.satisfactionScore)}`}
              <span className={styles.subtle}> {formatDate(ticket.closedAt ?? ticket.modifiedAt)}, {ticket.requester.name}</span>
              {ticket.satisfactionComment && <div>{ticket.satisfactionComment}</div>}
            </li>
          ))}
        </ul>
      )}
    </AsyncView>
  );
};
