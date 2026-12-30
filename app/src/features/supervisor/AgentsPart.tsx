import * as React from 'react';
import { AsyncView, CardGrid, ChartGrid, DataTable, DefaultButton, EmptyState, ListToolbar, Section, Segments, StatCard, Switch, TextInput } from '../../components';
import { sharedStrings, supervisorStrings as text } from '../../loc';
import type { IAgentNumbers } from '../../rules';
import { useServices } from '../../shell/context';
import { agentsToCsv, performanceColumns, sortAgents } from './agentColumns';
import { CategoryFilter, categoryNameOf, toCategoryId } from './CategoryFilter';
import { Counts } from './Counts';
import { ReportInfo } from './PeriodFilter';
import styles from './Supervisor.module.scss';
import { useExport } from './useExport';
import { type IPeriodState, useQueryFilters, useReport } from './useFilters';
import { useLocalPages } from './useLocalPages';

/** Agents in the charts. The table has all of them. */
const TOP = 8;

/** Every agent with the work that lies there now and the work done in the period. */
export const AgentsPart: React.FC<{ period: IPeriodState; round: number }> = ({ period, round }) => {
  const { configuration, reports } = useServices();
  const [query, setQuery] = useQueryFilters();
  const { category, inactive } = query;
  const [search, setSearch] = React.useState('');
  const [view, setView] = React.useState<'charts' | 'table'>('charts');
  const [sort, setSort] = React.useState({ key: 'loadPercent', descending: true });
  const report = useReport(async range => reports.getAgentNumbers(range, await categoryNameOf(configuration, toCategoryId(category))), period, [category, round]);
  const exporting = useExport();

  const wanted = search.trim().toLowerCase();
  const shown = sortAgents((report.data?.data ?? []).filter(({ agent }) =>
    (inactive === '1' || agent.isActive) && (!wanted || `${agent.person.name} ${agent.person.email}`.toLowerCase().indexOf(wanted) >= 0)
  ), sort.key, sort.descending);
  const pages = useLocalPages(shown);
  const total = (key: 'open' | 'assignedInRange' | 'resolvedInRange' | 'breached'): number =>
    shown.reduce((sum, row: IAgentNumbers) => sum + row[key], 0);

  const topOf = (key: 'open' | 'resolvedInRange'): { key: string; label: string; count: number }[] =>
    shown.map(row => ({ key: row.agent.person.email, label: row.agent.person.name, count: row[key] })).sort((a, b) => b.count - a.count).slice(0, TOP);

  return (
    <>
        <ListToolbar label={text.filters} count={[category, inactive].filter(Boolean).length} onClear={category || inactive || search.trim() ? () => {
          setSearch('');
          setQuery({ category: undefined, inactive: undefined });
        } : undefined}
          extra={<Segments label={text.viewLabel} value={view} onChange={setView} options={[{ key: 'charts', text: text.viewCharts }, { key: 'table', text: text.viewTable }]} />}
          search={<TextInput type="search" label={text.searchAgents} placeholder={text.searchAgents} value={search} onChange={setSearch} />}
          actions={
            <DefaultButton iconProps={{ iconName: 'Download' }} text={sharedStrings.exportCsv} disabled={exporting.isBusy || shown.length === 0}
              onClick={() => exporting.run('agents.csv', () => Promise.resolve({ data: agentsToCsv(shown), isComplete: !!report.data?.isComplete }))} />
          }>
          <CategoryFilter value={category} onChange={id => setQuery({ category: id })} />
          <Switch label={text.showInactive} checked={inactive === '1'} onChange={checked => setQuery({ inactive: checked ? '1' : undefined })} />
        </ListToolbar>
      <AsyncView state={report} shape="page">
        {data => (
          <>
            <CardGrid isStrip>
              <StatCard tone="info" label={text.cardOpen} value={total('open')} hint={text.rightNow} />
              <StatCard tone="marker" label={text.received} value={total('assignedInRange')} hint={text.inPeriod} />
              <StatCard tone="success" label={text.finished} value={total('resolvedInRange')} hint={text.inPeriod} />
              <StatCard label={text.cardOverdue} value={total('breached')} hint={text.rightNow} tone={total('breached') > 0 ? 'danger' : 'success'}
                to="/tickets" query={{ queue: 'breached', category }} />
            </CardGrid>
            {view === 'charts' ? (
              <ChartGrid>
                <Section title={text.byAgentOpen}><Counts label={text.byAgentOpen} items={topOf('open')} /></Section>
                <Section title={text.byAgentFinished}><Counts label={text.byAgentFinished} items={topOf('resolvedInRange')} /></Section>
              </ChartGrid>
            ) : (
              <DataTable label={text.performanceTitle} items={pages.items} paging={pages.paging} getKey={row => row.agent.person.email} columns={performanceColumns()}
                sort={sort} onSort={(key, descending) => setSort({ key, descending })}
                empty={data.data.length === 0
                  ? <EmptyState icon="People" title={text.noAgents} text={text.noAgentsHint} />
                  : <EmptyState icon="Search" title={text.noMatch} text={text.noMatchHint} />} />
            )}
            <p className={styles.hint}>{text.performanceHint} {text.performanceScope}</p>
            <ReportInfo reports={[data]} />
          </>
        )}
      </AsyncView>
    </>
  );
};
