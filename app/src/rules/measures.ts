/**
 * Numbers for the dashboards, reports and analytics. Every function takes tickets that are already loaded and gives
 * plain numbers; screens add the words. Days, weeks (from Monday) and months follow the time zone of the site.
 *
 * Linked tickets and spam are left out, except in the overview by status (spam) and for the satisfaction score
 * (linked tickets). Differences from the sample are listed in README.md.
 */
import type { WorkingCalendar } from './calendar';
import { HOUR, timeOf } from './calendar';
import { articleAge } from './articles';
import type { IRuleArticle } from './articles';
import { isEscalationRunning } from './escalation';
import { satisfactionSummary } from './satisfaction';
import type { ISatisfactionSummary } from './satisfaction';
import { finishedLate, firstReplyMet, isFinished, isLinked, isOpen, slaInfo, slaState, ticketTimes } from './sla';
import type { ISlaResult } from './sla';
import { samePerson } from './text';
import type { IRulePerson, IRuleTicket, SlaState, TicketPriority, TicketStatus } from './types';

/** A ticket with the columns that only reports need. */
export interface IMeasuredTicket extends IRuleTicket {
  type: string;
  channel: string;
}

const MINUTE = 60000;

export interface ICount<T extends string = string> {
  key: T;
  count: number;
}

/** Date limits as ISO text; both ends are included, and a missing end is open. */
export interface IRange {
  from?: string;
  to?: string;
}
export type PeriodName = 'today' | 'thisWeek' | 'thisMonth';

export function isWithin(value: string | undefined, range: IRange): boolean {
  const time = timeOf(value);
  return !isNaN(time) && !(time < timeOf(range.from)) && !(time > timeOf(range.to));
}

function rangeOf(from: number, to: number): IRange {
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/** Tickets that count in queues and reports. */
export function reportable<T extends IRuleTicket>(tickets: T[]): T[] {
  return tickets.filter(ticket => !isLinked(ticket) && ticket.status !== 'Spam');
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function countBy<T, K extends string>(tickets: T[], keyOf: (ticket: T) => K): ICount<K>[] {
  const counts: ICount<K>[] = [];
  tickets.forEach(ticket => {
    const key = keyOf(ticket);
    const known = counts.filter(item => item.key === key)[0];
    if (known) {
      known.count++;
    } else {
      counts.push({ key, count: 1 });
    }
  });
  return counts.sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1));
}

export function periodOf(name: PeriodName, calendar: WorkingCalendar, now: Date): IRange {
  const time = now.getTime();
  const from = name === 'today' ? calendar.dayStart(time)
    : name === 'thisWeek' ? calendar.weekStart(time) : calendar.monthStart(time);
  return rangeOf(from, time);
}

/** A complete month: 0 = this month, -1 = last month. */
export function monthRange(offset: number, calendar: WorkingCalendar, now: Date): IRange {
  return rangeOf(calendar.monthStart(now.getTime(), offset), calendar.monthStart(now.getTime(), offset + 1) - 1);
}

/** When the work ended: the closing date of a closed ticket, otherwise the resolution date. */
export function finishedAt(ticket: Pick<IRuleTicket, 'status' | 'resolvedAt' | 'closedAt'>): string | undefined {
  if (!isFinished(ticket)) {
    return undefined;
  }
  return ticket.status === 'Closed' ? ticket.closedAt || ticket.resolvedAt : ticket.resolvedAt || ticket.closedAt;
}

/** Average working minutes from creation to resolution. Undefined when nothing was resolved. */
export function averageResolutionMinutes(tickets: IRuleTicket[], calendar: WorkingCalendar): number | undefined {
  const times = tickets
    .filter(ticket => isFinished(ticket) && !!ticket.resolvedAt)
    .map(ticket => calendar.forPriority(ticket.priority).workingTimeBetween(timeOf(ticket.createdAt), timeOf(ticket.resolvedAt)));
  return times.length > 0
    ? Math.round(times.reduce((sum, time) => sum + time, 0) / times.length / MINUTE) : undefined;
}

/** Average working minutes from assignment to the end of the work. */
export function averageHandlingMinutes(tickets: IRuleTicket[], calendar: WorkingCalendar): number | undefined {
  const times = tickets
    .filter(ticket => !!ticket.assignedAt && !!finishedAt(ticket))
    .map(ticket => Math.max(0, calendar.forPriority(ticket.priority).workingTimeBetween(timeOf(ticket.assignedAt), timeOf(finishedAt(ticket)))));
  return times.length > 0
    ? Math.round(times.reduce((sum, time) => sum + time, 0) / times.length / MINUTE) : undefined;
}

/** Share of finished tickets that met their due date, 0 to 100. Undefined when no finished ticket has a due date. */
export function slaMetPercent(tickets: IRuleTicket[]): number | undefined {
  const finished = tickets.filter(ticket => isFinished(ticket) && !!ticket.dueAt);
  return finished.length > 0
    ? percent(finished.filter(ticket => !finishedLate(ticket)).length, finished.length) : undefined;
}

export function firstReplyMetPercent(tickets: IRuleTicket[]): number | undefined {
  const answered = tickets.map(firstReplyMet).filter((isMet): isMet is boolean => isMet !== undefined);
  return answered.length > 0 ? percent(answered.filter(Boolean).length, answered.length) : undefined;
}

export interface IDayActivity {
  /** Local date, "2026-12-25". */
  date: string;
  created: number;
  resolved: number;
  /** 0 when no reply dates were passed. */
  replies: number;
}

/** One entry per local day of the range, at most `maxDays`, oldest first. */
export function activityPerDay(
  tickets: IRuleTicket[], range: { from: string; to: string }, calendar: WorkingCalendar, replyDates: string[] = [],
  maxDays: number = 400
): IDayActivity[] {
  const last = calendar.dayNumber(timeOf(range.to));
  const first = Math.max(calendar.dayNumber(timeOf(range.from)), last - maxDays + 1);
  const days: IDayActivity[] = [];
  for (let day = first; day <= last; day++) {
    days.push({ date: calendar.localDate(day), created: 0, resolved: 0, replies: 0 });
  }
  const add = (value: string | undefined, field: 'created' | 'resolved' | 'replies'): void => {
    const time = timeOf(value);
    const day = isNaN(time) ? undefined : days[calendar.dayNumber(time) - first];
    if (day) {
      day[field]++;
    }
  };
  reportable(tickets).forEach(ticket => {
    add(ticket.createdAt, 'created');
    add(finishedAt(ticket), 'resolved');
  });
  replyDates.forEach(date => add(date, 'replies'));
  return days;
}

/** The last seven days including today. */
export function lastSevenDays(calendar: WorkingCalendar, now: Date): { from: string; to: string } {
  return { from: new Date(calendar.dayStart(now.getTime(), -6)).toISOString(), to: now.toISOString() };
}

// Requester ----------------------------------------------------------------------------------------------------------

export interface IRequesterSummary {
  open: number;
  resolvedThisMonth: number;
  /** The open ticket with the latest change. */
  latestOpenId?: number;
}

export function requesterSummary(ownTickets: IRuleTicket[], calendar: WorkingCalendar, now: Date): IRequesterSummary {
  // Linked tickets count here: for the requester they are own tickets.
  const open = ownTickets.filter(isOpen).sort((a, b) => timeOf(b.modifiedAt) - timeOf(a.modifiedAt));
  const month = periodOf('thisMonth', calendar, now);
  return {
    open: open.length,
    resolvedThisMonth: ownTickets.filter(ticket => isWithin(finishedAt(ticket), month)).length,
    latestOpenId: open.length > 0 ? open[0].id : undefined
  };
}

// Agent --------------------------------------------------------------------------------------------------------------

export interface IAgentDashboard {
  open: number;
  createdYesterday: number;
  finishedThisWeek: number;
  finishedLastWeek: number;
  breached: number;
  /** Tickets without an agent in the categories of this agent. */
  unassignedInMyCategories: number;
}

export function agentDashboard(
  tickets: IRuleTicket[], agent: IRulePerson, agentCategories: string[], calendar: WorkingCalendar, now: Date
): IAgentDashboard {
  const counted = reportable(tickets);
  const mine = counted.filter(ticket => samePerson(ticket.assignedAgent, agent));
  const time = now.getTime();
  const yesterday = rangeOf(calendar.dayStart(time, -1), calendar.dayStart(time) - 1);
  const thisWeek = periodOf('thisWeek', calendar, now);
  const lastWeek = rangeOf(calendar.weekStart(time, -1), calendar.weekStart(time) - 1);
  const categories = agentCategories.map(name => name.toLowerCase());
  return {
    open: mine.filter(isOpen).length,
    createdYesterday: mine.filter(ticket => isWithin(ticket.createdAt, yesterday)).length,
    finishedThisWeek: mine.filter(ticket => isWithin(finishedAt(ticket), thisWeek)).length,
    finishedLastWeek: mine.filter(ticket => isWithin(finishedAt(ticket), lastWeek)).length,
    breached: mine.filter(ticket => slaState(ticket, calendar, now) === 'Breached').length,
    unassignedInMyCategories: counted.filter(ticket =>
      !ticket.assignedAgent && isOpen(ticket) && categories.indexOf(ticket.categoryName.toLowerCase()) >= 0).length
  };
}

export interface IAgentReport {
  finishedThisMonth: number;
  /** Overdue tickets, without those that were escalated and have a new due date. */
  breached: number;
  /** Percentage of the agent's tickets that are not overdue now. 100 without tickets. */
  notOverduePercent: number;
  averageHandlingMinutes?: number;
  teamAverageHandlingMinutes?: number;
  byCategory: ICount[];
  byPriority: ICount<TicketPriority>[];
}

/** "My reports". The seven-day chart comes from `activityPerDay`. */
export function agentReport(
  tickets: IRuleTicket[], agent: IRulePerson, calendar: WorkingCalendar, now: Date
): IAgentReport {
  const team = reportable(tickets);
  const mine = team.filter(ticket => samePerson(ticket.assignedAgent, agent));
  const breached = mine.filter(ticket =>
    slaState(ticket, calendar, now) === 'Breached' && !isEscalationRunning(ticket, now)).length;
  const month = periodOf('thisMonth', calendar, now);
  return {
    finishedThisMonth: mine.filter(ticket => isWithin(finishedAt(ticket), month)).length,
    breached,
    notOverduePercent: mine.length > 0 ? percent(mine.length - breached, mine.length) : 100,
    averageHandlingMinutes: averageHandlingMinutes(mine, calendar),
    teamAverageHandlingMinutes: averageHandlingMinutes(team, calendar),
    byCategory: countBy(mine, ticket => ticket.categoryName),
    byPriority: (['Critical', 'High', 'Medium', 'Low'] as TicketPriority[])
      .map(key => ({ key, count: mine.filter(ticket => ticket.priority === key).length }))
  };
}

// Supervisor ---------------------------------------------------------------------------------------------------------

export interface IDashboardNumbers {
  total: number;
  open: number;
  unassigned: number;
  /** Includes spam. */
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
  bySla: Record<SlaState, number>;
  /** Open tickets that wait for a first reply longer than they should. */
  firstReplyLate: number;
  createdInRange: number;
  resolvedInRange: number;
  /** Tickets of the range that were reopened at least once. */
  reopenedInRange: number;
}

/** Tickets that were created or finished in the range, plus everything that is still open. */
export function dashboardNumbers(
  tickets: IRuleTicket[], range: IRange, calendar: WorkingCalendar, now: Date
): IDashboardNumbers {
  const chosen = tickets.filter(ticket => !isLinked(ticket)
    && (isOpen(ticket) || isWithin(ticket.createdAt, range) || isWithin(finishedAt(ticket), range)));
  const counted = reportable(chosen);
  const byStatus: Record<TicketStatus, number> = {
    New: 0, Assigned: 0, InProgress: 0, Pending: 0, Escalated: 0, Resolved: 0, Closed: 0, Merged: 0, Spam: 0
  };
  const byPriority: Record<TicketPriority, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const bySla: Record<SlaState, number> = {
    None: 0, Paused: 0, Unconfigured: 0, Breached: 0, AtRisk: 0, OnTrack: 0
  };
  chosen.forEach(ticket => { byStatus[ticket.status]++; });
  counted.forEach(ticket => {
    byPriority[ticket.priority]++;
    bySla[slaState(ticket, calendar, now)]++;
  });
  return {
    total: counted.length,
    open: counted.filter(isOpen).length,
    unassigned: counted.filter(ticket => isOpen(ticket) && !ticket.assignedAgent).length,
    byStatus,
    byPriority,
    bySla,
    firstReplyLate: counted.filter(ticket => slaInfo(ticket, calendar, now).firstReply?.state === 'Breached').length,
    createdInRange: counted.filter(ticket => isWithin(ticket.createdAt, range)).length,
    resolvedInRange: counted.filter(ticket => isWithin(finishedAt(ticket), range)).length,
    reopenedInRange: counted.filter(ticket => ticket.reopenCount > 0
      && (isWithin(ticket.createdAt, range) || isWithin(finishedAt(ticket), range))).length
  };
}

/** Overdue and at-risk tickets with their due state, most urgent first. */
export function breachRows<T extends IRuleTicket>(
  tickets: T[], calendar: WorkingCalendar, now: Date
): { ticket: T; sla: ISlaResult }[] {
  return reportable(tickets)
    .map(ticket => ({ ticket, sla: ticketTimes(ticket, calendar, now) }))
    .filter(row => row.sla.state === 'Breached' || row.sla.state === 'AtRisk')
    .sort((a, b) => timeOf(a.ticket.dueAt) - timeOf(b.ticket.dueAt));
}

export interface IMeasuredAgent {
  person: IRulePerson;
  availability: string;
  isActive: boolean;
  maxOpenTickets: number;
}

export type Workload = 'inactive' | 'unavailable' | 'available' | 'busy' | 'overloaded';

/** Limits of the sample: busy from 60%, overloaded from 90% of the maximum. */
export function workload(agent: Pick<IMeasuredAgent, 'isActive' | 'availability'>, loadPercent: number): Workload {
  if (!agent.isActive) {
    return 'inactive';
  }
  if (agent.availability === 'Unavailable') {
    return 'unavailable';
  }
  return loadPercent >= 90 ? 'overloaded' : loadPercent >= 60 ? 'busy' : 'available';
}

export interface IAgentNumbers {
  agent: IMeasuredAgent;
  /** Open tickets now, whatever the range. */
  open: number;
  /** New and Assigned. */
  waiting: number;
  inProgress: number;
  pending: number;
  escalated: number;
  breached: number;
  maxOpen: number;
  /** Open tickets as a share of the maximum. Above 100 when somebody has more than the maximum. */
  loadPercent: number;
  workload: Workload;
  /** Created in the range. */
  assignedInRange: number;
  /** Finished in the range: resolved, closed or merged. */
  resolvedInRange: number;
  /** Completed in the range before and after the due date. Tickets without a due date are in neither. */
  withinTat: number;
  outOfTat: number;
  slaMetPercent?: number;
  averageResolutionMinutes?: number;
  averageHandlingMinutes?: number;
  averageScore?: number;
  /** Tickets of the range that were reopened at least once. */
  reopened: number;
}

export function agentNumbers(
  tickets: IRuleTicket[], agents: IMeasuredAgent[], range: IRange, defaultMaximum: number,
  calendar: WorkingCalendar, now: Date
): IAgentNumbers[] {
  const counted = reportable(tickets);
  return agents.map(agent => {
    const isOwn = (ticket: IRuleTicket): boolean => samePerson(ticket.assignedAgent, agent.person);
    const own = counted.filter(isOwn);
    const open = own.filter(isOpen);
    const having = (...statuses: TicketStatus[]): number =>
      open.filter(ticket => statuses.indexOf(ticket.status) >= 0).length;
    const done = own.filter(ticket => isWithin(finishedAt(ticket), range));
    const created = own.filter(ticket => isWithin(ticket.createdAt, range));
    const scored = tickets.filter(ticket => isOwn(ticket) && isWithin(finishedAt(ticket), range));
    const measured = done.filter(ticket => !!ticket.dueAt);
    const outOfTat = measured.filter(finishedLate).length;
    const maxOpen = agent.maxOpenTickets || defaultMaximum;
    const loadPercent = percent(open.length, maxOpen);
    return {
      agent,
      open: open.length,
      waiting: having('New', 'Assigned'),
      inProgress: having('InProgress'),
      pending: having('Pending'),
      escalated: having('Escalated'),
      breached: open.filter(ticket => slaState(ticket, calendar, now) === 'Breached').length,
      maxOpen,
      loadPercent,
      workload: workload(agent, loadPercent),
      assignedInRange: created.length,
      resolvedInRange: done.length,
      withinTat: measured.length - outOfTat,
      outOfTat,
      slaMetPercent: slaMetPercent(done),
      averageResolutionMinutes: averageResolutionMinutes(done, calendar),
      averageHandlingMinutes: averageHandlingMinutes(done, calendar),
      averageScore: satisfactionSummary(scored).average,
      reopened: own.filter(ticket => ticket.reopenCount > 0
        && (isWithin(ticket.createdAt, range) || isWithin(finishedAt(ticket), range))).length
    };
  });
}

// Analytics ----------------------------------------------------------------------------------------------------------

/** This month so far next to the complete last month. `previous` is undefined when there is nothing to compare. */
export interface ITrend {
  current?: number;
  previous?: number;
}

export interface IMonthVolume {
  /** "2026-12" */
  month: string;
  total: number;
  breached: number;
  finished: number;
  open: number;
}

/** Tickets by month of creation, oldest first. The three parts add up to the total. */
export function monthlyVolume(
  tickets: IRuleTicket[], calendar: WorkingCalendar, now: Date, monthCount: number = 7
): IMonthVolume[] {
  const counted = reportable(tickets);
  const months: IMonthVolume[] = [];
  for (let offset = 1 - monthCount; offset <= 0; offset++) {
    const range = monthRange(offset, calendar, now);
    const raised = counted.filter(ticket => isWithin(ticket.createdAt, range));
    const breached = raised.filter(ticket => slaState(ticket, calendar, now) === 'Breached').length;
    const finished = raised.filter(isFinished).length;
    months.push({
      month: calendar.localDate(calendar.dayNumber(timeOf(range.from))).slice(0, 7),
      total: raised.length,
      breached,
      finished,
      open: raised.length - breached - finished
    });
  }
  return months;
}

export interface IMonthTrends {
  created: ITrend;
  finished: ITrend;
  averageResolutionMinutes: ITrend;
}

export function monthTrends(tickets: IRuleTicket[], calendar: WorkingCalendar, now: Date): IMonthTrends {
  const counted = reportable(tickets);
  const [current, previous] = [monthRange(0, calendar, now), monthRange(-1, calendar, now)];
  const created = (range: IRange): number => counted.filter(ticket => isWithin(ticket.createdAt, range)).length;
  const done = (range: IRange): IRuleTicket[] => counted.filter(ticket => isWithin(finishedAt(ticket), range));
  return {
    created: { current: created(current), previous: created(previous) || undefined },
    finished: { current: done(current).length, previous: done(previous).length || undefined },
    averageResolutionMinutes: {
      current: averageResolutionMinutes(done(current), calendar),
      previous: averageResolutionMinutes(done(previous), calendar)
    }
  };
}

export interface IAnalyticsNumbers {
  byCategory: ICount[];
  byPriority: ICount[];
  byChannel: ICount[];
  byType: ICount[];
  slaMetPercent?: number;
  /** Of the finished tickets that were answered: share with a first reply in time. */
  firstReplyMetPercent?: number;
  averageResolutionMinutes?: number;
  satisfaction: ISatisfactionSummary;
}

/** Distribution of the tickets created in the range, and quality of those finished in the range. */
export function analyticsNumbers(
  tickets: IMeasuredTicket[], range: IRange, calendar: WorkingCalendar
): IAnalyticsNumbers {
  const counted = reportable(tickets);
  const created = counted.filter(ticket => isWithin(ticket.createdAt, range));
  const done = counted.filter(ticket => isWithin(finishedAt(ticket), range));
  return {
    byCategory: countBy(created, ticket => ticket.categoryName),
    byPriority: countBy(created, ticket => ticket.priority),
    byChannel: countBy(created, ticket => ticket.channel),
    byType: countBy(created, ticket => ticket.type),
    slaMetPercent: slaMetPercent(done),
    firstReplyMetPercent: firstReplyMetPercent(done),
    averageResolutionMinutes: averageResolutionMinutes(done, calendar),
    satisfaction: satisfactionSummary(tickets.filter(ticket => isWithin(finishedAt(ticket), range)))
  };
}

// Assistant ----------------------------------------------------------------------------------------------------------

export type SessionOutcome =
  | 'open' | 'solved' | 'not_helpful' | 'reported_harmful' | 'ticket_created' | 'not_found' | 'blocked' | 'limit'
  | 'error';
export type QualityOutcome = SessionOutcome | 'abandoned';

export interface IMeasuredSession {
  outcome: SessionOutcome;
  startedAt: string;
}

/** An open session older than this counts as abandoned. */
export const ABANDONED_AFTER_HOURS = 24;

export interface IAssistantQuality {
  sessions: number;
  byOutcome: Record<QualityOutcome, number>;
  /** Solved without a ticket as a percentage of all sessions; undefined without sessions. */
  deflectionPercent?: number;
}

export function assistantQuality(sessions: IMeasuredSession[], range: IRange, now: Date): IAssistantQuality {
  const byOutcome: Record<QualityOutcome, number> = {
    open: 0, solved: 0, not_helpful: 0, reported_harmful: 0, ticket_created: 0, not_found: 0, blocked: 0, limit: 0,
    error: 0, abandoned: 0
  };
  const chosen = sessions.filter(session => isWithin(session.startedAt, range));
  chosen.forEach(session => {
    const isAbandoned = session.outcome === 'open'
      && now.getTime() - timeOf(session.startedAt) > ABANDONED_AFTER_HOURS * HOUR;
    byOutcome[isAbandoned ? 'abandoned' : session.outcome]++;
  });
  return {
    sessions: chosen.length,
    byOutcome,
    deflectionPercent: chosen.length > 0 ? percent(byOutcome.solved, chosen.length) : undefined
  };
}

export interface IKnowledgeSummary {
  total: number;
  published: number;
  waitingForApproval: number;
  outdated: number;
}

export function knowledgeSummary(articles: IRuleArticle[], calendar: WorkingCalendar, now: Date): IKnowledgeSummary {
  const published = articles.filter(article => article.status === 'Published');
  return {
    total: articles.length,
    published: published.length,
    waitingForApproval: articles.filter(article => article.status === 'In Review').length,
    outdated: published.filter(article => articleAge(article, calendar, now) === 'outdated').length
  };
}

/** What one person achieved in a period, and what lies there now. */
export interface IInsightNumbers {
  open: number;
  overdue: number;
  resolved: number;
  withinTat: number;
  outOfTat: number;
  slaMetPercent?: number;
  averageTatMinutes?: number;
}

export function insightNumbers(tickets: IMeasuredTicket[], range: IRange, calendar: WorkingCalendar, now: Date): IInsightNumbers {
  const counted = reportable(tickets);
  const done = counted.filter(ticket => isWithin(finishedAt(ticket), range));
  const measured = done.filter(ticket => !!ticket.dueAt);
  const outOfTat = measured.filter(finishedLate).length;
  return {
    open: counted.filter(isOpen).length, overdue: counted.filter(ticket => slaState(ticket, calendar, now) === 'Breached').length, resolved: done.length,
    withinTat: measured.length - outOfTat, outOfTat, slaMetPercent: slaMetPercent(done), averageTatMinutes: averageResolutionMinutes(done, calendar)
  };
}
