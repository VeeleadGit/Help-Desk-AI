import * as React from 'react';
import { AsyncView, Chips, ListToolbar, Page, Surface, TextInput, useAsync } from '../../components';
import { supervisorStrings as text } from '../../loc';
import { useServices } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { CategoryFilter, PriorityFilter, toCategoryId, toPriority } from './CategoryFilter';
import { DueTable } from './DueTable';
import { RefreshButton, ReportInfo } from './PeriodFilter';
import styles from './Supervisor.module.scss';
import { matchesTicket } from './TicketCells';
import { useQueryFilters } from './useFilters';
import { WaitingTable } from './WaitingTable';

type Tab = 'overdue' | 'soon' | 'waiting';
const TABS: readonly Tab[] = ['overdue', 'soon', 'waiting'];

const DueDatesScreen: React.FC = () => {
  const { reports, tickets } = useServices();
  const [query, setQuery] = useQueryFilters();
  const [search, setSearch] = React.useState('');
  const tab = TABS.find(name => name === query.tab) ?? 'overdue';
  const filter = { search, categoryId: toCategoryId(query.category), priority: toPriority(query.priority) };

  const breaches = useAsync(() => reports.getBreaches(), [reports]);
  const waiting = useAsync(() => tickets.listStalePending(), [tickets]);
  const refresh = (): void => {
    reports.refresh();
    breaches.reload();
    waiting.reload();
  };

  const rows = (breaches.data?.data ?? []).filter(row => matchesTicket(row.ticket, filter));
  const overdue = rows.filter(row => row.sla.state === 'Breached');
  const soon = rows.filter(row => row.sla.state === 'AtRisk');
  const late = (waiting.data ?? []).filter(row => matchesTicket(row.ticket, filter));
  const isFiltered = !!(search.trim() || filter.categoryId || filter.priority);
  // No number while a list is not known yet: "0" would be wrong.
  const count = (list: readonly unknown[], isKnown: boolean): number | undefined => (isKnown ? list.length : undefined);

  return (
    <Page title={text.dueDatesTitle} subtitle={text.dueDatesHint} back={<RouteLink to="/dashboard">{text.backToToday}</RouteLink>} commands={<RefreshButton onClick={refresh} disabled={breaches.isLoading || waiting.isLoading} />}>
      <Surface>
      <Chips<Tab> label={text.dueDatesTitle} value={tab} onChange={key => setQuery({ tab: key === 'overdue' ? undefined : key })} options={[
        { key: 'overdue', text: text.tabOverdue, count: count(overdue, !!breaches.data) },
        { key: 'soon', text: text.tabDueSoon, count: count(soon, !!breaches.data) },
        { key: 'waiting', text: text.tabWaiting, count: count(late, !!waiting.data) }
      ]} />
      <ListToolbar label={text.filters} count={[filter.priority, filter.categoryId].filter(Boolean).length} onClear={isFiltered ? () => {
        setSearch('');
        setQuery({ priority: undefined, category: undefined });
      } : undefined}
        search={<TextInput type="search" label={text.searchTickets} placeholder={text.searchTickets} value={search} onChange={setSearch} />}>
        <PriorityFilter value={filter.priority} onChange={priority => setQuery({ priority })} />
        <CategoryFilter value={query.category} onChange={category => setQuery({ category })} />
      </ListToolbar>
      <div className={styles.tabPanel}>
        {tab === 'waiting' ? (
          <AsyncView state={waiting}>
            {() => <WaitingTable rows={late} isFiltered={isFiltered} onChanged={refresh} />}
          </AsyncView>
        ) : (
          <AsyncView state={breaches}>
            {report => (
              <>
                <ReportInfo reports={[report]} />
                <DueTable key={tab} rows={tab === 'overdue' ? overdue : soon} readAt={report.readAt} isFiltered={isFiltered} onChanged={refresh}
                  label={tab === 'overdue' ? text.cardOverdue : text.cardDueSoon} emptyTitle={tab === 'overdue' ? text.overdueNone : text.dueSoonNone} />
              </>
            )}
          </AsyncView>
        )}
      </div>
      </Surface>
    </Page>
  );
};
export default DueDatesScreen;
