import * as React from 'react';
import {
  AsyncView, CardGrid, channelText, ChartData, ChartGrid, ColumnChart, formatDuration, formatMonth, formatMonthShort, formatNumber, formatPercent, type IChartSeries,
  PercentChart, priorityText, Section, SelectInput, slaText, StatCard, statusText, typeText
} from '../../components';
import { type SlaState, SOURCE_CHANNELS, type SourceChannel, TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES, type TicketType } from '../../domain';
import { format, supervisorStrings as text } from '../../loc';
import type { IAnalyticsNumbers, IDashboardNumbers, IMonthTrends, IMonthVolume, ITrend } from '../../rules';
import { useServices } from '../../shell/context';
import { scoreText } from './agentColumns';
import { Counts } from './Counts';
import { ReportInfo } from './PeriodFilter';
import { SeriesTable } from './SeriesTable';
import styles from './Supervisor.module.scss';
import { answersText } from './texts';
import { type IPeriodState, useReport } from './useFilters';

const VOLUME: readonly IChartSeries[] = [
  { key: 'finished', name: text.finished, tone: 'done' }, { key: 'open', name: text.openPart, tone: 'new' }, { key: 'overdue', name: text.overduePart, tone: 'late' }
];
const DUE_STATES: readonly SlaState[] = ['Breached', 'AtRisk', 'OnTrack', 'Paused', 'Unconfigured'];

/** Months, the chosen period in detail, and what is open now. */
export const TicketsPart: React.FC<{ period: IPeriodState; round: number }> = ({ period, round }) => {
  const { reports } = useServices();
  const report = useReport(async range => {
    const [analytics, all] = await Promise.all([reports.getAnalytics(range), reports.getDashboard(range)]);
    return { data: { ...analytics.data, all: all.data }, isComplete: analytics.isComplete && all.isComplete, readAt: analytics.readAt };
  }, period, [round]);

  return (
    <AsyncView state={report} shape="page">
      {result => (
        <>
          <Numbers numbers={result.data} trends={result.data.trends} />
          <ChartGrid>
            <Section title={text.monthVolume}>
              <ColumnChart isStacked series={VOLUME} points={result.data.months.map(row => ({
                key: row.month, label: formatMonth(row.month), short: formatMonthShort(row.month), values: [row.finished, row.open, row.breached]
              }))} />
              <ChartData>
                <SeriesTable<IMonthVolume> label={text.monthVolume} rowHeader={text.month} items={result.data.months} getKey={row => row.month} getLabel={row => formatMonth(row.month)}
                  total={{ header: text.total, value: row => row.total }}
                  series={[
                    { key: 'finished', header: text.finished, value: row => row.finished },
                    { key: 'open', header: text.openPart, value: row => row.open },
                    { key: 'overdue', header: text.overduePart, value: row => row.breached }
                  ]} />
              </ChartData>
            </Section>
            <Section title={text.monthSla}>
              <PercentChart series={{ key: 'met', name: text.metDueDate, tone: 'done' }}
                points={result.data.months.map(row => ({ key: row.month, label: formatMonth(row.month), short: formatMonthShort(row.month), values: [row.slaMetPercent] }))} />
              <ChartData>
                <SeriesTable label={text.monthSla} rowHeader={text.month} items={result.data.months} getKey={row => row.month} getLabel={row => formatMonth(row.month)}
                  series={[{ key: 'met', header: text.metDueDate, value: row => row.slaMetPercent, text: row => formatPercent(row.slaMetPercent) }]} />
              </ChartData>
            </Section>
            <Breakdown numbers={result.data} all={result.data.all} />
          </ChartGrid>
          <ReportInfo reports={[result]} />
        </>
      )}
    </AsyncView>
  );
};

/** The period, and the current month beside the one before. */
const Numbers: React.FC<{ numbers: IAnalyticsNumbers; trends: IMonthTrends }> = ({ numbers, trends }) => {
  const { satisfaction } = numbers;
  // Neither colour nor arrow: more tickets are not "bad", and an unfinished month is not comparable day by day.
  const trend = (label: string, { current, previous }: ITrend, show: (value: number) => string): React.ReactElement => (
    <StatCard tone="info" label={format(text.trendLabel, label)} value={`${current === undefined ? '-' : show(current)} / ${previous === undefined ? '-' : show(previous)}`} hint={text.trendSection} />
  );
  return (
    <CardGrid isStrip>
      <StatCard tone="marker" label={text.received} value={numbers.byType.reduce((sum, item) => sum + item.count, 0)} hint={text.inPeriod} />
      <StatCard tone="success" label={text.metDueDate} value={formatPercent(numbers.slaMetPercent)} hint={numbers.slaMetPercent === undefined ? text.notEnoughData : text.monthSlaHint} />
      <StatCard tone="marker" label={text.averageResolution} value={formatDuration(numbers.averageResolutionMinutes)} hint={text.workingTimeHint} />
      <StatCard tone="success" label={text.averageScore} value={scoreText(satisfaction.average)} hint={answersText(satisfaction.answers)} />
      {trend(text.trendCreated, trends.created, formatNumber)}
      {trend(text.trendFinished, trends.finished, formatNumber)}
    </CardGrid>
  );
};

type Part = 'category' | 'priority' | 'type' | 'channel' | 'score' | 'status' | 'openPriority' | 'due';

/** One chart for every way to divide the tickets; the choice stands in its head. */
const Breakdown: React.FC<{ numbers: IAnalyticsNumbers; all: IDashboardNumbers }> = ({ numbers, all }) => {
  const [part, setPart] = React.useState<Part>('category');
  const countOf = (list: { key: string; count: number }[], key: string): number => list.find(item => item.key === key)?.count ?? 0;
  const parts: Record<Part, { title: string; items: { key: string; label: string; count: number }[] }> = {
    category: { title: text.byCategory, items: numbers.byCategory.map(({ key, count }) => ({ key, label: key || text.noCategory, count })) },
    priority: { title: text.newByPriority, items: TICKET_PRIORITIES.map(key => ({ key, label: priorityText(key), count: countOf(numbers.byPriority, key) })) },
    type: { title: text.byType, items: TICKET_TYPES.map((key: TicketType) => ({ key, label: typeText(key), count: countOf(numbers.byType, key) })) },
    channel: { title: text.byChannel, items: SOURCE_CHANNELS.map((key: SourceChannel) => ({ key, label: channelText(key), count: countOf(numbers.byChannel, key) })) },
    score: { title: text.satisfaction, items: [5, 4, 3, 2, 1].map(score => ({ key: String(score), label: format(text.scoreLabel, score), count: numbers.satisfaction.distribution[score - 1] })) },
    status: { title: text.byStatus, items: TICKET_STATUSES.map(status => ({ key: status, label: statusText(status), count: all.byStatus[status] })) },
    openPriority: { title: text.byPriority, items: TICKET_PRIORITIES.map(key => ({ key, label: priorityText(key), count: all.byPriority[key] })) },
    due: { title: text.byDueState, items: DUE_STATES.map(state => ({ key: state, label: slaText(state), count: all.bySla[state] })) }
  };
  const isMix = part === 'status' || part === 'openPriority';
  return (
    <Section title={text.breakdown} commands={
      <div className={styles.headSelect}>
        <SelectInput<Part> label={text.breakdown} value={part} onChange={setPart} options={(Object.keys(parts) as Part[]).map(key => ({ key, text: parts[key].title }))} />
      </div>
    }>
      <Counts label={parts[part].title} items={parts[part].items} />
      {isMix && <p className={styles.hint}>{text.mixHint}</p>}
    </Section>
  );
};
