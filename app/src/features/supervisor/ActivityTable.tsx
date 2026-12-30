import * as React from 'react';
import { ChartData, ColumnChart, formatDate, formatDay, formatDayMonth, formatMonth, formatMonthShort, type IChartSeries } from '../../components';
import { supervisorStrings as text } from '../../loc';
import type { IDayActivity } from '../../rules';
import { type ActivityStep, activityStep, groupActivity, type IActivityRow } from './activity';
import { SeriesTable } from './SeriesTable';

const SERIES: readonly IChartSeries[] = [{ key: 'created', name: text.received, tone: 'new' }, { key: 'resolved', name: text.finished, tone: 'done' }];

/** New and completed tickets by day, week or month depending on the length of the period, and all figures as a table on request. */
export const ActivityTable: React.FC<{ days: readonly IDayActivity[]; label?: string; step?: ActivityStep }> = ({ days, label, step = activityStep(days.length) }) => {
  const names = { day: text.day, week: text.week, month: text.month };
  const rows = groupActivity(days, step);
  const getLabel = (row: IActivityRow): string =>
    // Noon keeps the calendar date in every time zone from -11 to +11 hours.
    (step === 'day' ? formatDay(row.start) : step === 'week' ? formatDate(`${row.start}T12:00:00Z`) : formatMonth(row.start));
  return (
    <>
      <ColumnChart series={SERIES} points={rows.map(row => ({
        key: row.start, label: step === 'day' ? formatDate(`${row.start}T12:00:00Z`) : getLabel(row), short: step === 'month' ? formatMonthShort(row.start) : formatDayMonth(row.start), values: [row.created, row.resolved]
      }))} />
      <ChartData>
        <SeriesTable<IActivityRow>
          label={label ?? text.activityLabel}
          rowHeader={names[step]}
          items={rows}
          getKey={row => row.start}
          getLabel={getLabel}
          series={[
            { key: 'created', header: text.received, value: row => row.created },
            { key: 'resolved', header: text.finished, value: row => row.resolved },
            { key: 'replies', header: text.replies, value: row => row.replies }
          ]}
        />
      </ChartData>
    </>
  );
};
