import { Pivot, PivotItem } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, Page, SideLayout } from '../../components';
import { sharedStrings, supervisorStrings as text } from '../../loc';
import { useServices } from '../../shell/context';
import { useRouter } from '../../shell/router';
import { useBackToAdmin } from '../../shell/useBackToAdmin';
import { AgentsPart } from './AgentsPart';
import { AssistantQuality } from './AssistantQuality';
import { OverviewPart } from './OverviewPart';
import { PeriodFilter } from './PeriodFilter';
import { REPORT_PERIODS } from './periods';
import { TicketsPart } from './TicketsPart';
import { useExport } from './useExport';
import { usePeriod } from './useFilters';

type Tab = 'overview' | 'tickets' | 'agents' | 'assistant';
const TABS: readonly { key: Tab; icon: string; title: () => string }[] = [
  { key: 'overview', icon: 'BarChartVertical', title: () => text.tabOverview }, { key: 'tickets', icon: 'Ticket', title: () => text.tabTickets },
  { key: 'agents', icon: 'People', title: () => text.tabAgents }, { key: 'assistant', icon: 'Robot', title: () => text.tabAssistant }
];

/** All figures of the team on one page. The period belongs to every part. */
const ReportsScreen: React.FC = () => {
  const { reports } = useServices();
  const { location, navigate } = useRouter();
  const backToAdmin = useBackToAdmin();
  const period = usePeriod(REPORT_PERIODS, 'last30Days');
  const exporting = useExport();
  const [round, setRound] = React.useState(0);
  // The old address of the page about agents leads here.
  const tab = TABS.find(({ key }) => key === location.query.tab)?.key ?? (location.path === '/performance' ? 'agents' : 'overview');

  return (
    <Page isFill title={text.analyticsTitle} back={backToAdmin} commands={
      <>
        <DefaultButton iconProps={{ iconName: 'Refresh' }} text={sharedStrings.refresh} onClick={() => {
          reports.refresh();
          setRound(round + 1);
        }} />
        <DefaultButton iconProps={{ iconName: 'Download' }} text={text.exportTickets} title={text.exportTicketsHint} disabled={exporting.isBusy}
          onClick={() => exporting.run('tickets.csv', async () => reports.exportTickets({ created: await period.resolve(), isLinked: false }))} />
      </>
    }>
      <SideLayout nav={
        <Pivot selectedKey={tab} headersOnly aria-label={text.analyticsTitle}
          onLinkClick={item => navigate('/analytics', { query: { ...location.query, tab: item?.props.itemKey === 'overview' ? undefined : item?.props.itemKey }, replace: true })}>
          {TABS.map(({ key, icon, title }) => <PivotItem key={key} itemKey={key} headerText={title()} itemIcon={icon} />)}
        </Pivot>
      } end={<PeriodFilter period={period} />}>
        {tab === 'overview' && <OverviewPart period={period} round={round} />}
        {tab === 'tickets' && <TicketsPart period={period} round={round} />}
        {tab === 'agents' && <AgentsPart period={period} round={round} />}
        {tab === 'assistant' && <AssistantQuality period={period} round={round} />}
      </SideLayout>
    </Page>
  );
};
export default ReportsScreen;
