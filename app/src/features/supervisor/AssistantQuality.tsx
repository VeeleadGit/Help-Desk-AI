import * as React from 'react';
import {
  AsyncView, Badge, CardGrid, ChartGrid, DataTable, EmptyState, formatDateTime, formatNumber, formatPercent, type IColumn, InlineMessage, ListToolbar,
  Section, Segments, SelectInput, StatCard, usePagedList, ValueList
} from '../../components';
import type { AiSessionOutcome, IAiSession } from '../../domain';
import { assistantStrings, format, supervisorStrings as text } from '../../loc';
import type { IAssistantQuality, QualityOutcome } from '../../rules';
import { useServices } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { ReportInfo } from './PeriodFilter';
import styles from './Supervisor.module.scss';
import { outcomeText, withShare } from './texts';
import { type IPeriodState, useReport } from './useFilters';

/** Good and neutral results first, then those that need attention. */
const OUTCOMES: readonly QualityOutcome[] = [
  'solved', 'ticket_created', 'not_helpful', 'not_found', 'abandoned', 'open', 'reported_harmful', 'blocked', 'limit', 'error'
];
const REVIEW: readonly AiSessionOutcome[] = ['reported_harmful', 'not_helpful', 'not_found', 'blocked', 'error'];
/** Below this number one conversation moves the percentage by more than three points. */
const FEW_SESSIONS = 30;

/**
 * Measures of the assistant. They show what was logged and say what cannot be concluded from it: a click on "solved" is
 * neither proof of a correct answer nor of a ticket that was avoided.
 */
export const AssistantQuality: React.FC<{ period: IPeriodState; round: number }> = ({ period, round }) => {
  const { reports } = useServices();
  const [view, setView] = React.useState<'charts' | 'review'>('charts');
  const report = useReport(range => reports.getAiQuality(range), period, [round]);
  return (
    <AsyncView state={report} shape="page" isEmpty={({ data, isComplete }) => data.sessions === 0 && isComplete}
      empty={<EmptyState icon="Robot" title={text.aiNone} text={text.aiNoneHint} />}>
      {result => (
        <>
          <Numbers quality={result.data}>
            <Segments label={text.viewLabel} value={view} onChange={setView} options={[{ key: 'charts', text: text.viewCharts }, { key: 'review', text: text.viewReview }]} />
          </Numbers>
          {view === 'charts' ? <Outcomes quality={result.data} /> : <SessionsToReview period={period} round={round} />}
          <ReportInfo reports={[result]} />
        </>
      )}
    </AsyncView>
  );
};

const Numbers: React.FC<{ quality: IAssistantQuality; children?: React.ReactNode }> = ({ quality: { sessions, byOutcome, deflectionPercent }, children }) => (
  <>
    <ListToolbar label={text.viewLabel} extra={children} />
    <CardGrid isStrip>
      <StatCard tone="info" label={text.aiSessions} value={sessions} />
      <StatCard tone="success" label={text.aiDeflection} value={formatPercent(deflectionPercent)} hint={format(text.aiDeflectionHint, formatNumber(byOutcome.solved), formatNumber(sessions))} />
      <StatCard tone="marker" label={text.aiTickets} value={byOutcome.ticket_created} />
      <StatCard tone="warning" label={text.aiNotHelpful} value={byOutcome.not_helpful} />
      <StatCard label={text.aiReported} value={byOutcome.reported_harmful} tone={byOutcome.reported_harmful > 0 ? 'danger' : 'success'}
        hint={byOutcome.reported_harmful > 0 ? text.aiReportedHint : undefined} />
    </CardGrid>
  </>
);

const Outcomes: React.FC<{ quality: IAssistantQuality }> = ({ quality: { sessions, byOutcome } }) => (
  <ChartGrid>
    <Section title={text.aiOutcomes}>
      <ValueList label={text.aiOutcomes} items={OUTCOMES.map(outcome => ({
        key: outcome, label: outcomeText(outcome), value: byOutcome[outcome], valueText: withShare(byOutcome[outcome], sessions)
      }))} />
    </Section>
    <Section title={text.aiDefinitionTitle}>
      {sessions < FEW_SESSIONS && <InlineMessage kind="info">{format(text.aiFew, sessions)}</InlineMessage>}
      <p className={styles.hint}>{text.aiDefinition}</p>
      <p className={styles.hint}>{text.aiLimits}</p>
      <p className={styles.hint}>{text.aiOutcomesNote}</p>
    </Section>
  </ChartGrid>
);

const SessionsToReview: React.FC<{ period: IPeriodState; round: number }> = ({ period, round }) => {
  const { aiLog } = useServices();
  const [outcome, setOutcome] = React.useState<AiSessionOutcome | ''>('');
  const list = usePagedList(
    async request => aiLog.query({ range: await period.resolve(), outcomes: outcome ? [outcome] : [...REVIEW], ...request }), [aiLog, period.id, outcome, round], 25
  );
  const columns: IColumn<IAiSession>[] = [
    { key: 'started', header: text.started, isShort: true, render: session => formatDateTime(session.startedAt) },
    { key: 'result', header: text.aiReviewResult, width: '200px', render: session => <Badge tone={session.outcome === 'reported_harmful' ? 'danger' : 'neutral'}>{outcomeText(session.outcome)}</Badge> },
    { key: 'question', header: text.aiQuestion, width: '260px', render: session => <div className={styles.details}>{session.question || <span className={styles.subtle}>{text.aiQuestionNotStored}</span>}</div> },
    { key: 'reason', header: text.aiReason, width: '150px', isOptional: true, render: session => <div className={styles.details}>{reasonText(session.reason)}</div> },
    { key: 'ticket', header: text.ticket, isShort: true, isOptional: true, render: session => <SessionTicket number={session.ticketNumber} /> },
    { key: 'reference', header: text.aiReference, isOptional: true, render: session => session.requestId || '-' }
  ];
  return (
    <Section title={text.aiReview}>
      <p className={styles.hint}>{text.aiReviewHint}</p>
      <ListToolbar label={text.filters} extra={
        <SelectInput<AiSessionOutcome | ''> label={text.aiReviewResult} value={outcome} onChange={setOutcome}
          options={[{ key: '', text: text.aiReviewAll }, ...REVIEW.map(key => ({ key, text: outcomeText(key) }))]} />
      } />
      <DataTable label={text.aiReview} items={list.items} columns={columns} getKey={session => session.id} paging={list} isLoading={list.isLoading} error={list.error}
        onRetry={list.reload} isHighlighted={session => session.outcome === 'reported_harmful'}
        empty={<EmptyState icon="Completed" title={text.aiReviewNone} text=" " />} />
    </Section>
  );
};

const SessionTicket: React.FC<{ number: string }> = ({ number }) => {
  const id = /^HD-(\d+)$/i.exec(number)?.[1];
  return id ? <RouteLink to={`/tickets/${id}`} className={styles.link}>{number}</RouteLink> : <>{number || '-'}</>;
};

/** Choices of the assistant panel are stored as codes; comments and technical codes are shown as they are. */
function reasonText(reason: string): string {
  return (assistantStrings as Record<string, string | undefined>)[`reason_${reason}`] ?? (reason || '-');
}
