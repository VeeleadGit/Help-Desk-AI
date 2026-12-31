import * as React from 'react';
import {
  AsyncView, CardGrid, categoryIcon, ChartData, ColumnChart, dayPart, DefaultButton, EmptyState, firstName, formatAgo, formatMonth, formatMonthShort, type IChartSeries,
  Initials, Page, PrimaryButton, Section, StatCard, TatShort, Tile, useAsync, ValueList
} from '../../components';
import type { TicketStatus } from '../../domain';
import { format, requesterStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import { AssistantLauncher, AssistantTopics, useAssistantCommand } from '../assistant';
import { NotificationItems } from '../notifications/NotificationItems';
import { useAutoRefresh } from '../ticketDetail';
import styles from './Home.module.scss';
import { type IHome, loadHome } from './loadHome';
import type { ITicketRow } from './loadTickets';
import { progressText, RequesterStatus } from './progress';

const LATEST = 4;
const SERIES: readonly IChartSeries[] = [{ key: 'created', name: strings.homeCreated, tone: 'new' }, { key: 'resolved', name: strings.homeResolved, tone: 'done' }];

/** "Good morning, Nadia", by the clock of the person. */
export function greeting(name: string, now: Date = new Date()): string {
  const part = dayPart(now);
  return format(part === 'morning' ? strings.homeMorning : part === 'afternoon' ? strings.homeAfternoon : strings.homeEvening, firstName(name));
}

/** Dashboard of an employee: the own tickets, what happened, and help. The robot at the edge opens the conversation with the assistant. */
const HomeScreen: React.FC = () => {
  const { services } = useApp();
  const home = useAsync(() => loadHome(services), [services]);
  useAutoRefresh(home);
  const { isSearch } = useAssistantCommand();
  return (
    <Page isTitleHidden title={strings.homeTitle}>
      <Head home={home.data} />
      <AsyncView state={home} shape="page">
        {data => (
          <>
            <CardGrid isCompact>
              <StatCard icon="Inbox" label={strings.homeCardOpen} value={data.open} to="/tickets" query={{ status: 'open' }} />
              <StatCard icon="Message" tone={data.waiting > 0 ? 'warning' : 'info'} label={strings.replyNeeded} value={data.waiting} to="/tickets" query={{ status: 'Pending' }} />
              <StatCard icon="Accept" tone="success" label={strings.statusResolvedThisMonth} value={data.resolvedThisMonth} to="/tickets" query={{ status: 'resolvedThisMonth' }} />
              <StatCard icon="Ticket" tone="marker" label={strings.homeCardTotal} value={data.total} to="/tickets" />
            </CardGrid>
            <div className={styles.main}>
              <div>
                <Section icon="Ticket" title={strings.homeRecent} commands={data.total > 0 && <RouteLink to="/tickets" className={styles.more}>{strings.showAll}</RouteLink>}>
                  {data.recent.length > 0
                    ? <ul className={styles.tickets}>{data.recent.map(row => <TicketRow key={row.ticket.id} row={row} />)}</ul>
                    : <EmptyState icon="Ticket" title={strings.noTickets} text={strings.noTicketsHint} />}
                </Section>
                {data.total > 0 ? <div className={styles.figures}><Figures home={data} /></div> : <NextSteps />}
              </div>
              <div>
                <Activity />
                <Section icon="Assistant" title={strings.homeHelp} subtitle={isSearch ? strings.homeHelpSearch : strings.homeHelpHint}><AssistantTopics /></Section>
              </div>
            </div>
          </>
        )}
      </AsyncView>
      <AssistantLauncher />
    </Page>
  );
};
export default HomeScreen;

/** Who is signed in, what is open, and the two things that people come for. */
const Head: React.FC<{ home: IHome | undefined }> = ({ home }) => {
  const { user: { person } } = useApp();
  const { navigate } = useRouter();
  const ask = useAssistantCommand();
  const waiting = home?.waiting ?? 0;
  return (
    <div className={styles.head}>
      <Initials name={person.name} />
      <div className={styles.person}>
        <h2>{greeting(person.name)}</h2>
        <p>{home ? (home.open === 0 ? strings.homeOpenNone : home.open === 1 ? strings.homeOpenOne : format(strings.homeOpenMany, home.open)) : '\u00a0'}
          {waiting > 0 && <> <RouteLink to="/tickets" query={{ status: 'Pending' }}>{waiting === 1 ? strings.homeOne : format(strings.homeMany, waiting)}</RouteLink></>}</p>
        <p className={styles.address}>{person.name}{person.email && ` · ${person.email}`}</p>
      </div>
      <div className={styles.commands}>
        <DefaultButton iconProps={{ iconName: ask.icon }} text={ask.text} aria-haspopup="dialog" onClick={ask.open} />
        <PrimaryButton iconProps={{ iconName: 'Add' }} text={strings.newTicket} onClick={() => navigate('/tickets/new')} />
      </div>
    </div>
  );
};

const STAGES = [1, 2, 3, 4];
/** Received, assigned, in progress, resolved. */
function stageOf(status: TicketStatus): number {
  return status === 'Spam' ? 0 : status === 'New' ? 1 : status === 'Assigned' ? 2 : status === 'InProgress' || status === 'Pending' || status === 'Escalated' ? 3 : 4;
}

const TicketRow: React.FC<{ row: ITicketRow }> = ({ row: { ticket, sla } }) => {
  const stage = stageOf(ticket.status);
  const look = ticket.status === 'Pending' ? styles.stageWaiting : ticket.status === 'Escalated' ? styles.stageUrgent : stage === STAGES.length ? styles.stageDone : '';
  return (
    <li>
      <Tile icon={categoryIcon({ name: ticket.categoryName })} tone={ticket.status === 'Pending' ? 'warning' : stage === STAGES.length ? 'success' : 'marker'} />
      <div className={styles.subject}>
        <span className={styles.small}>{ticket.number} · {formatAgo(ticket.modifiedAt)}</span>
        <RouteLink to={`/tickets/${ticket.id}`}>{ticket.title}</RouteLink>
        <span className={styles.small}>{progressText(ticket)}</span>
      </div>
      <div className={styles.progress}>
        <RequesterStatus ticket={ticket} />
        {/* The word above says the same. */}
        <span className={`${styles.stages} ${look}`} aria-hidden="true">{STAGES.map(step => <i key={step} className={step <= stage ? styles.stageOn : undefined} />)}</span>
      </div>
      <div className={styles.time}><span className={styles.small}>{strings.columnTat}</span><TatShort sla={sla} /></div>
    </li>
  );
};

const Activity: React.FC = () => {
  const { services, role } = useApp();
  const latest = useAsync(async () => (await services.notifications.list(role, { pageSize: LATEST })).items.slice(0, LATEST), [services, role]);
  return (
    <Section icon="History" title={strings.homeActivity} commands={<RouteLink to="/notifications" className={styles.more}>{strings.showAll}</RouteLink>}>
      <AsyncView state={latest} isEmpty={items => items.length === 0} empty={<EmptyState icon="Ringer" title={strings.homeNoActivity} text={strings.homeNoActivityHint} />}>
        {items => <div className={styles.activity}><NotificationItems items={items} onChanged={latest.reload} /></div>}
      </AsyncView>
    </Section>
  );
};

const Figures: React.FC<{ home: IHome }> = ({ home: { months, categories } }) => (
  <>
    <Section icon="BarChart4" title={strings.homeMonths} subtitle={strings.homeMonthsHint}>
      <ColumnChart series={SERIES} points={months.map(({ month, created, resolved }) => ({
        key: month, label: formatMonth(month), short: formatMonthShort(month), values: [created, resolved]
      }))} />
      <ChartData>
        <table className={styles.data}>
          <thead><tr><th scope="col">{strings.homeMonth}</th>{SERIES.map(({ key, name }) => <th key={key} scope="col">{name}</th>)}</tr></thead>
          <tbody>{months.map(({ month, created, resolved }) => <tr key={month}><th scope="row">{formatMonth(month)}</th><td>{created}</td><td>{resolved}</td></tr>)}</tbody>
        </table>
      </ChartData>
    </Section>
    <Section icon="Tag" title={strings.homeCategories}>
      <ValueList label={strings.homeCategories} items={categories.map(({ name, count }) => ({ key: name || '-', label: name || strings.homeNoCategory, value: count }))} />
    </Section>
  </>
);

/** For somebody without a ticket: what happens with the first one. */
const NextSteps: React.FC = () => (
  <Section icon="Document" title={strings.homeSteps}>
    <ol className={styles.steps}>{[strings.homeStepAsk, strings.stepAssign, strings.stepUpdates, strings.stepReply].map(text => <li key={text}>{text}</li>)}</ol>
  </Section>
);
