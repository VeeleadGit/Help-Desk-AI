import * as React from 'react';
import { AsyncView, CardGrid, ChartGrid, EmptyState, formatNumber, formatPercent, Ring, Section, StatCard, ValueList } from '../../components';
import { format, supervisorStrings as text } from '../../loc';
import { useServices } from '../../shell/context';
import { ActivityTable } from './ActivityTable';
import { scoreText } from './agentColumns';
import { Counts } from './Counts';
import { ReportInfo } from './PeriodFilter';
import { answersText } from './texts';
import { type IPeriodState, useReport } from './useFilters';

const TEAM_ROWS = 10;

/** The answers to: how much came in, how much was solved, in time, and are people satisfied. */
export const OverviewPart: React.FC<{ period: IPeriodState; round: number }> = ({ period, round }) => {
  const { reports } = useServices();
  const report = useReport(async range => {
    const [all, analytics, agents, activity] = await Promise.all([
      reports.getDashboard(range), reports.getAnalytics(range), reports.getAgentNumbers(range), reports.getActivity(range)
    ]);
    return {
      data: {
        all: all.data, analytics: analytics.data, activity: activity.data,
        agents: agents.data.filter(({ agent, resolvedInRange, open }) => agent.isActive || resolvedInRange + open > 0).sort((a, b) => b.resolvedInRange - a.resolvedInRange || b.open - a.open)
      },
      isComplete: all.isComplete && analytics.isComplete && agents.isComplete && activity.isComplete,
      readAt: all.readAt
    };
  }, period, [round]);
  const assistant = useReport(range => reports.getAiQuality(range), period, [round]);
  return (
    <AsyncView state={report} shape="page">
      {({ data: { all, analytics, agents, activity }, isComplete, readAt }) => (
        <>
          <CardGrid isStrip>
            <StatCard tone="marker" label={text.received} value={all.createdInRange} hint={format(text.stillOpen, formatNumber(all.open))} />
            <StatCard tone="success" label={text.finished} value={all.resolvedInRange} hint={format(text.reopenedCount, formatNumber(all.reopenedInRange))} />
            <StatCard tone="info" label={text.cardOpen} value={all.open} to="/tickets" query={{ queue: 'open' }} />
            <StatCard tone="marker" label={text.averageScore} value={scoreText(analytics.satisfaction.average)} hint={answersText(analytics.satisfaction.answers)} />
            <StatCard tone="info" label={text.aiSolved} value={assistant.data ? `${formatNumber(assistant.data.data.byOutcome.solved)} / ${formatNumber(assistant.data.data.sessions)}` : undefined}
              hint={text.assistantSolvedHint} to="/analytics" query={{ ...queryOf(period), tab: 'assistant' }} />
          </CardGrid>
          <ChartGrid>
            <Section title={text.weeksTitle}>
              {activity.some(day => day.created + day.resolved > 0) ? <ActivityTable days={activity} label={text.weeksTitle} step={activity.length < 14 ? 'day' : 'week'} /> : <EmptyState icon="Clock" title={text.activityNone} />}
            </Section>
            <Section title={text.compliance}>
              <Ring value={analytics.slaMetPercent} label={text.metDueDate}>
                {analytics.firstReplyMetPercent === undefined ? text.metHint : format(text.firstReplyMet, formatPercent(analytics.firstReplyMetPercent))}
              </Ring>
            </Section>
            <Section title={text.byAgentFinished}>
              {agents.length === 0 ? <EmptyState icon="People" title={text.noAgents} text={text.noAgentsHint} /> : (
                <ValueList label={text.byAgentFinished} items={agents.slice(0, TEAM_ROWS).map(row => ({
                  key: row.agent.person.email, label: row.agent.person.name, value: row.resolvedInRange,
                  valueText: row.slaMetPercent === undefined ? formatNumber(row.resolvedInRange) : `${formatNumber(row.resolvedInRange)} (${formatPercent(row.slaMetPercent)})`
                }))} />
              )}
            </Section>
            <Section title={text.byCategory}>
              <Counts label={text.byCategory} items={analytics.byCategory.map(({ key, count }) => ({ key, label: key || text.noCategory, count }))} />
            </Section>
          </ChartGrid>
          <ReportInfo reports={[{ isComplete, readAt }]} />
        </>
      )}
    </AsyncView>
  );
};

const queryOf = ({ choice }: IPeriodState): Record<string, string | undefined> => ({ period: choice.key, from: choice.from, to: choice.to });
