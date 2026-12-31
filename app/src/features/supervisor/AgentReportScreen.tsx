import * as React from 'react';
import {
  AsyncView, CardGrid, DataTable, DefaultButton, EmptyState, formatDate, formatDuration, formatNumber,
  formatPercent, type IColumn, InlineMessage, ListToolbar, Page, PersonCell, priorityText, Section, SelectInput, StatCard, StatusBadge, TicketName,
  useAsync, usePagedList, When
} from '../../components';
import { OPEN_STATUSES, type IPerson, type ITicket, TICKET_PRIORITIES } from '../../domain';
import { format, supervisorStrings as text } from '../../loc';
import { finishedAt, type IAgentNumbers, type IAnalyticsNumbers, type IDashboardNumbers } from '../../rules';
import { useServices } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { ActivityTable } from './ActivityTable';
import { scoreText } from './agentColumns';
import { Counts } from './Counts';
import { PeriodFilter, RefreshButton, ReportInfo } from './PeriodFilter';
import { REPORT_PERIODS } from './periods';
import styles from './Supervisor.module.scss';
import { answersText } from './texts';
import { useExport } from './useExport';
import { type IPeriodState, usePeriod, useQueryFilters, useReport } from './useFilters';
import { ticketColumns } from './TicketCells';

const FEEDBACK_ROWS = 10;

/** Report on one agent, or on the whole team when no agent is chosen. */
const AgentReportScreen: React.FC = () => {
  const { reports } = useServices();
  const [query, setQuery] = useQueryFilters();
  const period = usePeriod(REPORT_PERIODS, 'thisMonth');
  const exporting = useExport();
  const agents = useReport(range => reports.getAgentNumbers(range), period);
  const chosen = agents.data?.data.find(row => String(row.agent.person.id) === query.agent);
  const people = [...(agents.data?.data ?? [])].sort((a, b) => a.agent.person.name.localeCompare(b.agent.person.name));

  return (
    <Page title={text.reportsTitle} subtitle={text.performanceHint} back={<RouteLink to="/analytics" query={{ tab: 'agents' }}>{text.backToReports}</RouteLink>} commands={
      <>
        <RefreshButton onClick={agents.refresh} disabled={agents.isLoading} />
        <DefaultButton iconProps={{ iconName: 'Download' }} text={text.exportTickets} title={text.exportTicketsHint} disabled={exporting.isBusy || !agents.data}
          onClick={() => exporting.run('agent-report.csv', async () => reports.exportTickets({
            created: await period.resolve(), isLinked: false, ...(chosen ? { assignedTo: chosen.agent.person.email } : {})
          }))} />
      </>
    }>
      <ListToolbar label={text.filters} extra={<>
        <SelectInput label={text.agent} value={chosen ? query.agent : ''} onChange={id => setQuery({ agent: id || undefined })}
          options={[
            { key: '', text: text.wholeTeam },
            ...people.map(({ agent: { person, isActive } }) => ({
              key: String(person.id), text: isActive ? person.name : format(text.shareText, person.name, text.workloadinactive)
            }))
          ]} />
        <PeriodFilter period={period} />
      </>} />
      <AsyncView state={agents} shape="page">
        {report => (
          <>
            {query.agent && !chosen && <InlineMessage kind="warning">{text.unknownAgent}</InlineMessage>}
            {/* A new key for each agent, so that figures of one person never stand under the name of another. */}
            <ReportBody key={chosen?.agent.person.email ?? ''} row={chosen} rows={report.data} period={period} round={report.readAt} />
          </>
        )}
      </AsyncView>
    </Page>
  );
};
export default AgentReportScreen;

interface IFigure {
  value: number;
  hint?: string;
}
type Cards = Record<'open' | 'created' | 'finished' | 'overdue' | 'reopened', IFigure>;

function agentCards(row: IAgentNumbers): Cards {
  return {
    open: { value: row.open, hint: format(text.loadText, row.open, row.maxOpen, formatPercent(row.loadPercent)) },
    created: { value: row.assignedInRange },
    finished: { value: row.resolvedInRange },
    overdue: { value: row.breached, hint: text.rightNow },
    reopened: { value: row.reopened, hint: text.inPeriod }
  };
}

/** Counts every ticket, as the other figures on this page do, and names the part that no agent has. */
function teamCards(all: IDashboardNumbers, rows: readonly IAgentNumbers[]): Cards {
  const figure = (value: number, key: 'open' | 'assignedInRange' | 'resolvedInRange' | 'breached' | 'reopened', hint?: string): IFigure => {
    const withoutAgent = value - rows.reduce((total, row) => total + row[key], 0);
    const part = withoutAgent > 0 ? format(text.partWithoutAgent, formatNumber(withoutAgent)) : undefined;
    return { value, hint: [hint, part].filter(Boolean).join(', ') || undefined };
  };
  return {
    open: figure(all.open, 'open', text.rightNow),
    created: figure(all.createdInRange, 'assignedInRange'),
    finished: figure(all.resolvedInRange, 'resolvedInRange'),
    overdue: figure(all.bySla.Breached, 'breached', text.rightNow),
    reopened: figure(all.reopenedInRange, 'reopened', text.inPeriod)
  };
}

const ReportBody: React.FC<{ row?: IAgentNumbers; rows: IAgentNumbers[]; period: IPeriodState; round: string }> = ({ row, rows, period, round }) => {
  const { reports } = useServices();
  const person = row?.agent.person;
  const email = person?.email;
  const report = useReport(async range => {
    const [own, team, activity, feedback, all] = await Promise.all([
      reports.getAnalytics(range, email), reports.getAnalytics(range), reports.getActivity(range, email), reports.getFeedback(range, email), reports.getDashboard(range)
    ]);
    return {
      data: { own: own.data, team: team.data, activity: activity.data, feedback: feedback.data, cards: row ? agentCards(row) : teamCards(all.data, rows) },
      isComplete: own.isComplete && activity.isComplete && feedback.isComplete,
      readAt: own.readAt
    };
  }, period, [email, round]);

  return (
    <AsyncView state={report} shape="page">
      {({ data, isComplete, readAt }) => (
        <>
          <ReportInfo reports={[{ isComplete, readAt }]} />
          <CardGrid>
            <StatCard icon="Inbox" tone="info" label={text.openNow} {...data.cards.open} />
            <StatCard icon="Ticket" tone="marker" label={text.receivedInPeriod} {...data.cards.created} />
            <StatCard icon="Accept" tone="success" label={text.finishedInPeriod} {...data.cards.finished} />
            <StatCard icon="Clock" label={text.cardOverdue} {...data.cards.overdue} tone={data.cards.overdue.value > 0 ? 'danger' : 'success'} />
            <StatCard icon="Refresh" tone="warning" label={text.reopened} {...data.cards.reopened} />
            {!row && <TeamQuality numbers={data.team} />}
          </CardGrid>
          {row && <Comparison name={row.agent.person.name} own={data.own} team={data.team} row={row} />}
          <Section title={text.activity}>
            {data.activity.some(day => day.created + day.resolved + day.replies > 0)
              ? <ActivityTable days={data.activity} /> : <EmptyState icon="Clock" title={text.activityNone} />}
          </Section>
          <div className={styles.sideBySide}>
            <Section title={text.byCategory}>
              <Counts label={text.byCategory} items={data.own.byCategory.map(({ key, count }) => ({ key, label: key || text.noCategory, count }))} />
            </Section>
            <Section title={text.newByPriority}>
              <Counts label={text.newByPriority} items={TICKET_PRIORITIES.map(key => ({
                key, label: priorityText(key), count: data.own.byPriority.find(item => item.key === key)?.count ?? 0
              }))} />
            </Section>
          </div>
          <Feedback tickets={data.feedback} />
          {person && <OpenTickets person={person} round={round} />}
        </>
      )}
    </AsyncView>
  );
};

const TeamQuality: React.FC<{ numbers: IAnalyticsNumbers }> = ({ numbers }) => (
  <>
    <StatCard icon="Health" tone="info" label={text.metDueDate} value={formatPercent(numbers.slaMetPercent)} hint={text.inPeriod} />
    <StatCard icon="History" tone="marker" label={text.averageResolution} value={formatDuration(numbers.averageResolutionMinutes)} hint={text.workingTimeHint} />
    <StatCard icon="FavoriteStar" tone="success" label={text.averageScore} value={scoreText(numbers.satisfaction.average)} hint={answersText(numbers.satisfaction.answers)} />
  </>
);

interface IMeasureRow {
  key: string;
  label: string;
  own: string;
  team: string;
}

const Comparison: React.FC<{ name: string; own: IAnalyticsNumbers; team: IAnalyticsNumbers; row: IAgentNumbers }> = ({ name, own, team, row }) => {
  const score = ({ satisfaction }: IAnalyticsNumbers): string =>
    satisfaction.answers ? format(text.shareText, scoreText(satisfaction.average), answersText(satisfaction.answers)) : '-';
  const items: IMeasureRow[] = [
    { key: 'met', label: text.metDueDate, own: formatPercent(own.slaMetPercent), team: formatPercent(team.slaMetPercent) },
    { key: 'resolution', label: text.averageResolution, own: formatDuration(own.averageResolutionMinutes), team: formatDuration(team.averageResolutionMinutes) },
    { key: 'score', label: text.averageScore, own: score(own), team: score(team) }
  ];
  const columns: IColumn<IMeasureRow>[] = [
    { key: 'label', header: text.measure, render: item => item.label },
    { key: 'own', header: name, isNumber: true, render: item => item.own },
    { key: 'team', header: text.team, isNumber: true, render: item => item.team }
  ];
  return (
    <Section title={text.comparison}>
      <DataTable label={text.comparison} items={items} columns={columns} getKey={item => item.key} />
      <p className={styles.hint}>{text.workingTimeHint} {text.averageHandling}: {formatDuration(row.averageHandlingMinutes)}.</p>
    </Section>
  );
};

const Feedback: React.FC<{ tickets: ITicket[] }> = ({ tickets }) => {
  const [showAll, setShowAll] = React.useState(false);
  const columns: IColumn<ITicket>[] = [
    { key: 'ticket', header: text.ticket, width: '36%', isRowHeader: true, render: ticket => <TicketName ticket={ticket} meta={ticket.categoryName} /> },
    { key: 'score', header: text.score, render: ticket => ticket.satisfactionScore === undefined ? text.feedbackNoScore : format(text.feedbackScore, ticket.satisfactionScore) },
    { key: 'comment', header: text.comment, render: ticket => <div className={styles.details}>{ticket.satisfactionComment || '-'}</div> },
    { key: 'agent', header: text.agent, isOptional: true, render: ticket => <PersonCell person={ticket.assignedAgent} /> },
    { key: 'date', header: text.finished, isShort: true, isOptional: true, render: ticket => formatDate(finishedAt(ticket)) }
  ];
  return (
    <Section title={text.feedback}>
      <DataTable label={text.feedback} items={showAll ? tickets : tickets.slice(0, FEEDBACK_ROWS)} columns={columns} getKey={ticket => ticket.id}
        empty={<EmptyState icon="Feedback" title={text.feedbackNone} text={text.feedbackNoneHint} />} />
      {!showAll && tickets.length > FEEDBACK_ROWS && (
        <DefaultButton text={format(text.feedbackMore, formatNumber(tickets.length))} onClick={() => setShowAll(true)} />
      )}
    </Section>
  );
};

const OpenTickets: React.FC<{ person: IPerson; round: string }> = ({ person, round }) => {
  const { tickets } = useServices();
  const list = usePagedList(
    request => tickets.query({ assignedTo: person.email, statuses: [...OPEN_STATUSES], isLinked: false, ...request }), [tickets, person.email, round], 25
  );
  const sla = useAsync(() => tickets.getSlaMap(list.items), [tickets, list.data]);
  const columns: IColumn<ITicket>[] = [
    ...ticketColumns<ITicket>(ticket => ticket, ticket => sla.data?.[ticket.id]).filter(column => column.key !== 'agent'),
    { key: 'status', header: text.status, render: ticket => <StatusBadge status={ticket.status} /> },
    { key: 'created', header: text.created, isShort: true, isOptional: true, render: ticket => <When value={ticket.createdAt} /> }
  ];
  return (
    <Section title={text.openTickets}>
      <DataTable label={text.openTickets} items={list.items} columns={columns} getKey={ticket => ticket.id} isLoading={list.isLoading} error={list.error} onRetry={list.reload}
        paging={list} empty={<EmptyState icon="Completed" title={text.openTicketsNone} text=" " />} />
    </Section>
  );
};
