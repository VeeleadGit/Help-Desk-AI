import { type IAgent, type IDateRange, type ITicket, type ITicketQuery, OPEN_STATUSES } from '../domain';
import { serviceStrings } from '../loc';
import {
  type IInsightNumbers,
  activityPerDay, agentDashboard, agentNumbers, agentReport, analyticsNumbers, assistantQuality, breachRows, dashboardNumbers, finishedAt,
  type IActor, type IAgentDashboard, type IAgentNumbers, type IAgentReport, type IAssistantQuality,
  type IDashboardNumbers, type IDayActivity, type IKnowledgeSummary, type IMeasuredAgent,
  type IRequesterSummary, isWithin, knowledgeSummary, lastSevenDays, monthlyVolume, monthRange, monthTrends, periodOf, type PeriodName,
  reportable, insightNumbers, requesterSummary, sameEmail, samePerson, slaInfo, slaMetPercent, toCsv, turnaround, type WorkingCalendar
} from '../rules';
import type { IAnalytics, IReport, IReportService, ISlaInfo, ITicketService } from './contracts';
import { readAll, ruleError, type ServiceContext } from './ServiceContext';

const LIMIT = 20000;
const KEEP_MS = 60000;
/** Months shown in analytics, this month included. */
const MONTHS = 7;

interface ILoaded<T> {
  items: T[];
  isComplete: boolean;
  readAt: string;
}

/** Target, used time and result of the turnaround time, in hours, so that a spreadsheet can calculate with them. */
function tatCells(tat: ReturnType<typeof turnaround>): (number | string | undefined)[] {
  const hours = (minutes: number | undefined): number | undefined => (minutes === undefined ? undefined : Math.round(minutes / 6) / 10);
  return [hours(tat?.targetMinutes), hours(tat?.elapsedMinutes), tat?.isMet === undefined ? undefined : tat.isMet ? serviceStrings.csvYes : serviceStrings.csvNo];
}

/** Loads tickets once and lets `src/rules/measures.ts` work out the numbers. */
export class ReportService implements IReportService {
  private _cache: Record<string, { until: number; value: Promise<ILoaded<ITicket>> }> = {};

  public constructor(private readonly _context: ServiceContext, private readonly _tickets: ITicketService) {}

  public refresh(): void {
    this._cache = {};
  }

  public async getRequesterSummary(): Promise<IReport<IRequesterSummary>> {
    const { person } = await this._context.getUser();
    const loaded = await this._load(`own:${person.email}`, [{ requesterEmail: person.email }]);
    const calendar = await this._context.getCalendar();
    return report(loaded, requesterSummary(loaded.items, calendar, this._context.now()));
  }

  public async getAgentDashboard(): Promise<IReport<IAgentDashboard>> {
    const actor = await this._context.demandStaff();
    const [loaded, calendar, categories] = await Promise.all([
      this._loadSince(this._daysAgo(31)), this._context.getCalendar(), this._context.data.reference.listCategories()
    ]);
    const own = categories.filter(category => category.agents.some(entry => samePerson(entry.agent, actor))).map(category => category.name);
    return report(loaded, agentDashboard(loaded.items, actor, own, calendar, this._context.now()));
  }

  public async getAgentReport(): Promise<IReport<IAgentReport>> {
    const actor = await this._context.demandStaff();
    const [loaded, calendar] = await Promise.all([this._loadSince(await this._analyticsStart()), this._context.getCalendar()]);
    return report(loaded, agentReport(loaded.items, actor, calendar, this._context.now()));
  }

  public async getOwnInsights(range: IDateRange): Promise<IReport<IInsightNumbers>> {
    const actor = await this._context.demandStaff();
    const [loaded, calendar] = await Promise.all([this._loadFor(range), this._context.getCalendar()]);
    const own = loaded.items.filter(ticket => sameEmail(ticket.assignedAgent?.email, actor.email));
    return report(loaded, insightNumbers(own, range, calendar, this._context.now()));
  }

  public async getDashboard(range: IDateRange, categoryName?: string): Promise<IReport<IDashboardNumbers>> {
    await this._context.demandSupervisor();
    const [loaded, calendar] = await Promise.all([this._loadFor(range), this._context.getCalendar()]);
    return report(loaded, dashboardNumbers(inCategory(loaded.items, categoryName), range, calendar, this._context.now()));
  }

  public async getAgentNumbers(range: IDateRange, categoryName?: string): Promise<IReport<IAgentNumbers[]>> {
    await this._context.demandSupervisor();
    const [loaded, calendar, agents, settings] = await Promise.all([
      this._loadFor(range), this._context.getCalendar(), this._context.data.reference.listAgents(), this._context.getSetting('auto_assignment')
    ]);
    const items = inCategory(loaded.items, categoryName);
    return report(loaded, agentNumbers(items, withFormerAgents(agents, items), range, settings.maxTicketsPerAgent, calendar, this._context.now()));
  }

  public async getActivity(range: IDateRange, agentEmail?: string): Promise<IReport<IDayActivity[]>> {
    const actor = await this._context.demandStaff();
    demandOwn(actor, agentEmail);
    const now = this._context.now();
    const from = range.from ?? this._daysAgo(6);
    const to = range.to ?? now.toISOString();
    const [loaded, calendar, replies] = await Promise.all([
      this._loadFor({ from, to }), this._context.getCalendar(),
      readAll(request => this._context.data.comments.listRecent(from, request), LIMIT)
    ]);
    const tickets = agentEmail ? loaded.items.filter(ticket => sameEmail(ticket.assignedAgent?.email, agentEmail)) : loaded.items;
    const agents = await this._context.data.reference.listAgents();
    const dates = replies.items
      .filter(comment => (agentEmail ? sameEmail(comment.by.email, agentEmail) : agents.some(agent => samePerson(agent.person, comment.by))))
      .map(comment => comment.at);
    return report({ ...loaded, isComplete: loaded.isComplete && replies.isComplete }, activityPerDay(tickets, { from, to }, calendar, dates));
  }

  public async getLastSevenDays(): Promise<IDateRange> {
    return lastSevenDays(await this._context.getCalendar(), this._context.now());
  }

  public async getBreaches(): Promise<IReport<{ ticket: ITicket; sla: ISlaInfo }[]>> {
    const actor = await this._context.demandStaff();
    const [loaded, calendar] = await Promise.all([this._load('open', [OPEN_QUERY]), this._context.getCalendar()]);
    const tickets = actor.role === 'agent' ? loaded.items.filter(ticket => samePerson(ticket.assignedAgent, actor)) : loaded.items;
    return report(loaded, breachRows(tickets, calendar, this._context.now()));
  }

  public async getAnalytics(range: IDateRange, agentEmail?: string): Promise<IReport<IAnalytics>> {
    // Agents read their own figures only.
    demandOwn(await this._context.demandStaff(), agentEmail);
    const start = await this._analyticsStart();
    const from = range.from && range.from < start ? range.from : start;
    const [loaded, calendar] = await Promise.all([this._loadSince(from), this._context.getCalendar()]);
    const now = this._context.now();
    const items = agentEmail ? loaded.items.filter(ticket => sameEmail(ticket.assignedAgent?.email, agentEmail)) : loaded.items;
    const counted = reportable(items);
    return report(loaded, {
      ...analyticsNumbers(items, range, calendar),
      months: monthlyVolume(items, calendar, now, MONTHS).map((volume, index) => {
        const month = monthRange(index + 1 - MONTHS, calendar, now);
        return { ...volume, slaMetPercent: slaMetPercent(counted.filter(ticket => isWithin(finishedAt(ticket), month))) };
      }),
      trends: monthTrends(items, calendar, now)
    });
  }

  public async getFeedback(range: IDateRange, agentEmail?: string): Promise<IReport<ITicket[]>> {
    demandOwn(await this._context.demandStaff(), agentEmail);
    const loaded = await this._loadFor(range);
    const items = loaded.items
      .filter(ticket => (ticket.satisfactionScore !== undefined || !!ticket.satisfactionComment)
        && isWithin(finishedAt(ticket), range)
        && (!agentEmail || sameEmail(ticket.assignedAgent?.email, agentEmail)))
      .sort((a, b) => Date.parse(finishedAt(b) ?? '') - Date.parse(finishedAt(a) ?? ''));
    return report(loaded, items);
  }

  public async getAiQuality(range: IDateRange): Promise<IReport<IAssistantQuality>> {
    await this._context.demandSupervisor();
    const now = this._context.now();
    const loaded = await readAll(request => this._context.data.aiLog.query({ range, ...request }), LIMIT);
    return report({ ...loaded, readAt: now.toISOString() }, assistantQuality(loaded.items, range, now));
  }

  public async getKnowledgeSummary(): Promise<IReport<IKnowledgeSummary>> {
    await this._context.demandStaff();
    const now = this._context.now();
    const [loaded, calendar] = await Promise.all([
      readAll(request => this._context.data.knowledge.query(request), LIMIT), this._context.getCalendar()
    ]);
    return report({ ...loaded, readAt: now.toISOString() }, knowledgeSummary(loaded.items, calendar, now));
  }

  public async getPeriod(name: PeriodName): Promise<IDateRange> {
    return periodOf(name, await this._context.getCalendar(), this._context.now());
  }

  public async getRange(fromDate: string, toDate: string): Promise<IDateRange> {
    const calendar = await this._context.getCalendar();
    // Noon UTC is on the same calendar day nearly everywhere; the check moves it for the far east and west.
    const day = (date: string): number => {
      const guess = calendar.dayNumber(Date.parse(`${date}T12:00:00Z`));
      return [guess - 1, guess, guess + 1].find(number => calendar.localDate(number) === date) ?? guess;
    };
    return {
      from: new Date(calendar.startOfDay(day(fromDate))).toISOString(),
      to: new Date(calendar.startOfDay(day(toDate) + 1) - 1).toISOString()
    };
  }

  public async exportTickets(query: ITicketQuery): Promise<IReport<string>> {
    await this._context.demandStaff();
    const [{ items, isComplete }, calendar] = await Promise.all([this._tickets.queryAll(query, LIMIT), this._context.getCalendar()]);
    const now = this._context.now();
    const text = serviceStrings;
    const csv = toCsv(
      [
        text.csvNumber, text.csvTitle, text.csvStatus, text.csvPriority, text.csvType, text.csvCategory, text.csvSubCategory, text.csvRequester,
        text.csvAgent, text.csvCreated, text.csvDue, text.csvResolved, text.csvClosed, text.csvSla, text.csvChannel, text.csvReopened, text.csvScore,
        text.csvTatTarget, text.csvTat, text.csvTatMet
      ],
      items.map(ticket => [
        ticket.number, ticket.title, ticket.status, ticket.priority, ticket.type, ticket.categoryName, ticket.subCategoryName,
        ticket.requester.name, ticket.assignedAgent?.name, ticket.createdAt, ticket.dueAt, ticket.resolvedAt, ticket.closedAt,
        slaInfo(ticket, calendar, now).state, ticket.channel, ticket.reopenCount, ticket.satisfactionScore,
        ...tatCells(turnaround(ticket, calendar, now))
      ])
    );
    return { data: csv, isComplete, readAt: now.toISOString() };
  }

  /** Everything that is open, was created, or was finished since the date. */
  private _loadSince(from: string): Promise<ILoaded<ITicket>> {
    return this._load(`since:${from.slice(0, 10)}`, [OPEN_QUERY, { created: { from } }, { resolved: { from } }, { closed: { from } }]);
  }

  private _loadFor(range: IDateRange): Promise<ILoaded<ITicket>> {
    return range.from ? this._loadSince(range.from) : this._load('all', [{}]);
  }

  private _load(key: string, queries: ITicketQuery[]): Promise<ILoaded<ITicket>> {
    const cacheKey = `${this._context.role}|${key}`;
    const cached = this._cache[cacheKey];
    if (cached && cached.until > Date.now()) {
      return cached.value;
    }
    const value = Promise.all(queries.map(query => this._tickets.queryAll(query, LIMIT))).then(parts => {
      const byId = new Map<number, ITicket>();
      parts.forEach(part => part.items.forEach(ticket => byId.set(ticket.id, ticket)));
      return { items: Array.from(byId.values()), isComplete: parts.every(part => part.isComplete), readAt: this._context.now().toISOString() };
    });
    this._cache[cacheKey] = { until: Date.now() + KEEP_MS, value };
    value.catch(() => { delete this._cache[cacheKey]; });
    return value;
  }

  private _daysAgo(days: number): string {
    return new Date(this._context.now().getTime() - days * 86400000).toISOString();
  }

  private async _analyticsStart(): Promise<string> {
    const calendar: WorkingCalendar = await this._context.getCalendar();
    return monthRange(1 - MONTHS, calendar, this._context.now()).from as string;
  }
}

const OPEN_QUERY: ITicketQuery = { statuses: [...OPEN_STATUSES] };

function report<T>(loaded: Pick<ILoaded<unknown>, 'isComplete' | 'readAt'>, data: T): IReport<T> {
  return { data, isComplete: loaded.isComplete, readAt: loaded.readAt };
}

function inCategory(tickets: ITicket[], categoryName: string | undefined): ITicket[] {
  return categoryName ? tickets.filter(ticket => ticket.categoryName === categoryName) : tickets;
}

/** Agents may look at their own figures only. */
function demandOwn(actor: IActor, agentEmail: string | undefined): void {
  if (actor.role === 'agent' && !sameEmail(agentEmail, actor.email)) {
    throw ruleError('role');
  }
}

/** People who still have tickets but no row in HD_Agents are listed as inactive, so that their work does not disappear. */
function withFormerAgents(agents: IAgent[], tickets: ITicket[]): IMeasuredAgent[] {
  const result: IMeasuredAgent[] = [...agents];
  tickets.forEach(({ assignedAgent }) => {
    if (assignedAgent && !result.some(agent => samePerson(agent.person, assignedAgent))) {
      result.push({ person: assignedAgent, availability: 'Unavailable', isActive: false, maxOpenTickets: 0 });
    }
  });
  return result;
}
