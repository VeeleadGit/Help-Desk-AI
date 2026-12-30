import * as React from 'react';
import { AsyncView, CardGrid, DefaultButton, InlineMessage, Page, StatCard, useAsync } from '../../components';
import { agentStrings as strings, format } from '../../loc';
import { useApp } from '../../shell/context';
import { useAutoRefresh } from '../ticketDetail';
import { DelegateDialog } from './DelegateDialog';
import { WorkList } from './WorkList';

/** `/dashboard` for agents: their own work, the most urgent ticket first. */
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
    <Page isWelcome title={strings.dashboardTitle} subtitle={summary} commands={
      <DefaultButton text={strings.delegate} onClick={() => setIsDelegating(true)} />
    }>
      <AsyncView state={numbers}>
        {({ data, isComplete }) => (
          <>
            {!isComplete && <InlineMessage kind="warning">{strings.incomplete}</InlineMessage>}
            <CardGrid isCompact>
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
      <WorkList label={strings.myQueue} version={version} tabs={[
        { key: 'mine', label: strings.myQueue, count: numbers.data?.data.open, queue: 'mine', to: '/tickets', query: { queue: 'mine' } },
        { key: 'attention', label: strings.queueAttention, queue: 'attention', to: '/tickets', query: { queue: 'attention' } },
        { key: 'unassigned', label: strings.freeQueue, count: numbers.data?.data.unassignedInMyCategories, queue: 'unassigned', to: '/tickets', query: { queue: 'unassigned' } }
      ]} />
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
