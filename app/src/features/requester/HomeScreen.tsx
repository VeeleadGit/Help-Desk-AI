import * as React from 'react';
import {
  AsyncView, CardGrid, categoryIcon, ChartData, ChartRow, ColumnChart, Donut, EmptyState, formatAgo, formatMonth, formatMonthShort, type IChartSeries,
  Page, PrimaryButton, Section, StatCard, TatShort, Tile, useAsync
} from '../../components';
import type { TicketStatus } from '../../domain';
import { format, requesterStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import dashboard from '../dashboard/Dashboard.module.scss';
import { RecentActivity, Steps } from '../dashboard/parts';
import { WelcomeBand } from '../dashboard/WelcomeBand';
import { useAutoRefresh } from '../ticketDetail';
import styles from './Home.module.scss';
import { type IHome, loadHome } from './loadHome';
import type { ITicketRow } from './loadTickets';
import { progressText, RequesterStatus } from './progress';

const LATEST = 6;
const SERIES: readonly IChartSeries[] = [{ key: 'created', name: strings.homeCreated, tone: 'new' }, { key: 'resolved', name: strings.homeResolved, tone: 'done' }];

/** Dashboard of an employee: the figures of the last months first, then the own tickets, and what happened beside them. */
const HomeScreen: React.FC = () => {
  const { services } = useApp();
  const home = useAsync(() => loadHome(services), [services]);
  useAutoRefresh(home);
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
            <div className={dashboard.sideBySide}>
              <div>
                {data.total > 0
                  ? <ChartRow isPair><Months months={data.months} /><Categories categories={data.categories} /></ChartRow>
                  : <Steps title={strings.homeSteps} items={[strings.homeStepCreate, strings.stepAssign, strings.stepUpdates, strings.stepReply]} />}
                <Section icon="Ticket" title={strings.homeRecent} commands={data.total > 0 && <RouteLink to="/tickets" className={dashboard.more}>{strings.showAll}</RouteLink>}>
                  {data.recent.length > 0
                    ? <ul className={styles.tickets}>{data.recent.map(row => <TicketRow key={row.ticket.id} row={row} />)}</ul>
                    : <EmptyState icon="Ticket" title={strings.noTickets} text={strings.noTicketsHint} />}
                </Section>
              </div>
              <RecentActivity count={LATEST} />
            </div>
          </>
        )}
      </AsyncView>
    </Page>
  );
};
export default HomeScreen;

/** Who is signed in, what is open, and the button for a new ticket. */
const Head: React.FC<{ home: IHome | undefined }> = ({ home }) => {
  const { user: { person } } = useApp();
  const { navigate } = useRouter();
  const waiting = home?.waiting ?? 0;
  return (
    <WelcomeBand note={<>{person.name}{person.email && ` · ${person.email}`}</>} summary={home && (
      <>{home.open === 0 ? strings.homeOpenNone : home.open === 1 ? strings.homeOpenOne : format(strings.homeOpenMany, home.open)}
        {waiting > 0 && <> <RouteLink to="/tickets" query={{ status: 'Pending' }}>{waiting === 1 ? strings.homeOne : format(strings.homeMany, waiting)}</RouteLink></>}</>
    )}>
      <PrimaryButton iconProps={{ iconName: 'Add' }} text={strings.newTicket} onClick={() => navigate('/tickets/new')} />
    </WelcomeBand>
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

const Months: React.FC<Pick<IHome, 'months'>> = ({ months }) => (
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
);

const Categories: React.FC<Pick<IHome, 'categories'>> = ({ categories }) => (
  <Section icon="Tag" title={strings.homeCategories} subtitle={strings.homeCardTotal}>
    <Donut label={strings.homeCategories} unit={strings.homeUnit} items={categories.map(({ name, count }) => ({ key: name || '-', label: name || strings.homeNoCategory, value: count }))} />
  </Section>
);
