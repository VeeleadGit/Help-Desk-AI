import * as React from 'react';
import {
  AsyncView, CardGrid, ChartRow, DefaultButton, Donut, EmptyState, formatDuration, formatNumber, InlineMessage, Page, Ring, Section, StatCard, statusText, useAsync
} from '../../components';
import { OPEN_STATUSES } from '../../domain';
import { agentStrings as strings, format, supervisorStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import dashboard from '../dashboard/Dashboard.module.scss';
import { Facts, RecentActivity, Steps } from '../dashboard/parts';
import { WelcomeBand } from '../dashboard/WelcomeBand';
import { ActivityTable } from '../supervisor/ActivityTable';
import { useAutoRefresh } from '../ticketDetail';
import { DelegateDialog } from './DelegateDialog';
import { roleQuery } from './queues';
import { WorkList } from './WorkList';

const LATEST = 6;
/** Nobody has that many open tickets. The limit only protects against a list that was filled by a program. */
const MOST = 1000;

/** `/dashboard` for agents: the own figures, the own work with the most urgent ticket first, and what happened. */
const DashboardScreen: React.FC = () => {
  const { services } = useApp();
  const [version, setVersion] = React.useState(0);
  const [isDelegating, setIsDelegating] = React.useState(false);
  const refresh = React.useCallback(() => {
    services.reports.refresh();
    setVersion(value => value + 1);
  }, [services]);
  const numbers = useAsync(() => services.reports.getAgentDashboard(), [services, version]);
  useAutoRefresh({ ...numbers, reload: refresh });

  const open = numbers.data?.data.open;
  const overdue = numbers.data?.data.breached ?? 0;
  const summary = open === undefined ? undefined : [
    open === 0 ? strings.summaryNone : open === 1 ? strings.summaryOne : format(strings.summaryMany, open),
    overdue === 0 ? '' : overdue === 1 ? strings.summaryOverdueOne : format(strings.summaryOverdue, overdue)
  ].join(' ').trim();

  return (
    <Page isTitleHidden title={strings.dashboardTitle}>
      <WelcomeBand summary={summary} note={strings.dashboardNote}>
        <DefaultButton iconProps={{ iconName: 'AddFriend' }} text={strings.delegate} onClick={() => setIsDelegating(true)} />
      </WelcomeBand>
      <AsyncView state={numbers}>
        {({ data, isComplete }) => (
          <>
            {!isComplete && <InlineMessage kind="warning">{strings.incomplete}</InlineMessage>}
            <CardGrid isCompact isExplained>
              <StatCard icon="Clock" label={strings.cardBreached} value={data.breached} hint={data.breached > 0 ? strings.cardBreachedSome : strings.cardBreachedNone}
                tone={data.breached > 0 ? 'danger' : 'success'} to="/tickets" query={{ queue: 'mine' }} />
              <StatCard icon="Inbox" label={strings.cardOpen} value={data.open} hint={format(strings.cardOpenHint, data.createdYesterday)} to="/tickets" query={{ queue: 'mine' }} />
              <StatCard icon="AddFriend" tone={data.unassignedInMyCategories > 0 ? 'warning' : 'success'} label={strings.cardUnassigned} value={data.unassignedInMyCategories} 
                hint={data.unassignedInMyCategories > 0 ? strings.cardUnassignedSome : strings.cardUnassignedNone} to="/tickets" query={{ queue: 'unassigned' }} />
              <StatCard icon="Accept" label={strings.cardFinished} value={data.finishedThisWeek} hint={format(strings.cardFinishedHint, data.finishedLastWeek)} tone="success"
                to="/tickets" query={{ queue: 'resolved' }} />
            </CardGrid>
          </>
        )}
      </AsyncView>
      <Charts version={version} />
      <div className={dashboard.sideBySide}>
        <div>
          <WorkList label={strings.myQueue} version={version} tabs={[
            { key: 'mine', label: strings.myQueue, count: numbers.data?.data.open, queue: 'mine', to: '/tickets', query: { queue: 'mine' },
              empty: { title: strings.mineEmpty, text: strings.mineEmptyHint } },
            { key: 'attention', label: strings.queueAttention, queue: 'attention', to: '/tickets', query: { queue: 'attention' },
              empty: { title: strings.attentionEmpty, text: strings.attentionEmptyHint } },
            { key: 'unassigned', label: strings.freeQueue, count: numbers.data?.data.unassignedInMyCategories, queue: 'unassigned', to: '/tickets', query: { queue: 'unassigned' },
              empty: { title: strings.freeEmpty, text: strings.freeEmptyHint } }
          ]} />
          <Steps title={strings.steps} items={[strings.stepAccept, strings.stepReply, strings.stepStatus, strings.stepResolve]} />
        </div>
        <RecentActivity count={LATEST} version={version} />
      </div>
      {isDelegating && (
        <DelegateDialog onClose={() => setIsDelegating(false)} onDone={() => {
          setIsDelegating(false);
          refresh();
        }} />
      )}
    </Page>
  );
};
export default DashboardScreen;

/** Three questions about the own work: how much comes and goes, where it stands, and is it done in time. Each part is read on its own. */
const Charts: React.FC<{ version: number }> = ({ version }) => {
  const { services, role, user } = useApp();
  const { reports, tickets } = services;
  const email = user.person.email;
  const trend = useAsync(async () => (await reports.getActivity(await reports.getLastSevenDays(), email)).data, [reports, email, version]);
  const byStatus = useAsync(async () => {
    const { items } = await tickets.queryAll(roleQuery('mine', role, { me: user.person, now: new Date() }), MOST);
    return OPEN_STATUSES.map(status => ({ status, count: items.filter(ticket => ticket.status === status).length }));
  }, [tickets, role, email, version]);
  const sla = useAsync(async () => (await reports.getOwnInsights(await reports.getPeriod('thisMonth'))).data, [reports, version]);
  return (
    <ChartRow>
      <Section icon="BarChart4" title={strings.chartTrend} subtitle={strings.chartTrendHint}>
        <AsyncView state={trend}>{days => <ActivityTable days={days} label={strings.chartTrend} step="day" />}</AsyncView>
      </Section>
      <Section icon="Ticket" title={strings.chartStatus} subtitle={strings.chartStatusHint}>
        <AsyncView state={byStatus}>
          {items => <Donut label={strings.chartStatus} unit={strings.chartUnit} items={items.map(({ status, count }) => ({
            key: status, label: statusText(status), value: count, to: '/tickets', query: { queue: 'mine', status }
          }))} />}
        </AsyncView>
      </Section>
      <Section icon="Clock" title={strings.chartSla} subtitle={strings.chartSlaHint} commands={<RouteLink to="/reports" className={dashboard.more}>{strings.showAll}</RouteLink>}>
        <AsyncView state={sla}>
          {own => (own.resolved === 0 ? <EmptyState icon="Clock" title={supervisorStrings.chartNone} text="" /> : (
            <Ring value={own.slaMetPercent} label={supervisorStrings.metDueDate}>
              <Facts items={[
                { label: strings.insightWithin, value: formatNumber(own.withinTat) },
                { label: strings.insightOut, value: formatNumber(own.outOfTat) },
                { label: strings.insightTat, value: formatDuration(own.averageTatMinutes) }
              ]} />
            </Ring>
          ))}
        </AsyncView>
      </Section>
    </ChartRow>
  );
};
