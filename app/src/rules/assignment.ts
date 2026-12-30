import type { WorkingCalendar } from './calendar';
import { fieldAudit } from './audit';
import type { IAssignmentSettings } from './settings';
import { isLinked, isOpen } from './sla';
import { isStaff, refuse, statusFields, unassignedFields } from './status';
import { personKey, samePerson } from './text';
import type { AuditAction, IActor, IRulePerson, IRuleTicket, PlanResult, RuleCheck, TicketStatus } from './types';

/** One row of HD_Categories: an agent of the category and the place in the rotation. */
export interface IRotationEntry {
  /** ID of the row; decides between equal stages. */
  rowId: number;
  agent: IRulePerson;
  /** Missing or 0 = last. */
  stage?: number;
  isActive?: boolean;
  /** The row is meant for these sub-categories only; empty = for the whole category. */
  subCategoryIds?: number[];
}

/** One row of HD_Agents. */
export interface IRosterEntry {
  person: IRulePerson;
  availability: string;
  isActive: boolean;
}

export interface IAssignmentRequest {
  ticketId: number;
  subCategoryId?: number;
  rotation: IRotationEntry[];
  roster: IRosterEntry[];
  settings: IAssignmentSettings;
}

export interface IAssignmentChoice {
  agent?: IRulePerson;
  source: 'category' | 'roundRobin' | 'supervisor' | 'none';
  /** Why the category gave nobody; shown to staff. */
  problem?: 'off' | 'noAgentsMapped' | 'nobodyAvailable';
}

/** Only "Available" (or empty) people take part. "Busy" and "Unavailable" do not. */
export function isAvailable(entry: Pick<IRosterEntry, 'availability' | 'isActive'>): boolean {
  const state = (entry.availability || '').trim().toLowerCase();
  return entry.isActive && (state === '' || state === 'available');
}

function distinct<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen: { [key: string]: boolean } = {};
  return items.filter(item => {
    const key = keyOf(item);
    const isNew = !seen[key];
    seen[key] = true;
    return isNew;
  });
}

/** The ticket number decides, so no browser has to read other people's tickets to know whose turn it is. */
function byTurn(people: IRulePerson[], ticketId: number): IRulePerson | undefined {
  return people.length > 0 ? people[ticketId % people.length] : undefined;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const LAST = Number.MAX_VALUE;

/** Rows for the ticket's sub-category if there are any, otherwise the rows that are valid for the whole category. */
function matchingRows(rotation: IRotationEntry[], subCategoryId: number | undefined): IRotationEntry[] {
  const active = rotation.filter(row => row.isActive !== false);
  const special = active.filter(row => !!subCategoryId && (row.subCategoryIds || []).indexOf(subCategoryId) >= 0);
  return special.length > 0 ? special : active.filter(row => (row.subCategoryIds || []).length === 0);
}

/**
 * Positions of the entries that name an agent a second time for the same sub-category, or for the whole category.
 * Such an entry would change nothing, because every agent counts once.
 */
export function repeatedAgents(entries: Pick<IRotationEntry, 'agent' | 'subCategoryIds'>[]): number[] {
  const seen: { [key: string]: boolean } = {};
  return entries.map((entry, index) => {
    const areas = (entry.subCategoryIds || []).length > 0 ? entry.subCategoryIds as number[] : [0];
    const keys = areas.map(area => `${personKey(entry.agent)}|${area}`);
    const isRepeated = keys.some(key => seen[key]);
    keys.forEach(key => { seen[key] = true; });
    return isRepeated ? index : -1;
  }).filter(index => index >= 0);
}

export function chooseAgent(request: IAssignmentRequest): IAssignmentChoice {
  const { ticketId, roster, settings } = request;
  if (!settings.enabled) {
    return { source: 'none', problem: 'off' };
  }
  const rows = matchingRows(request.rotation, request.subCategoryId)
    .sort((a, b) => (a.stage || LAST) - (b.stage || LAST) || a.rowId - b.rowId);
  const mapped = distinct(rows, row => personKey(row.agent)).map(row => row.agent);
  const available = mapped.filter(agent => {
    const entry = roster.filter(row => samePerson(row.person, agent))[0];
    // As in the sample, somebody who has no row in HD_Agents counts as available.
    return !entry || isAvailable(entry);
  });
  const agent = byTurn(available, ticketId);
  if (agent) {
    return { agent, source: 'category' };
  }
  const problem = mapped.length === 0 ? 'noAgentsMapped' : 'nobodyAvailable';
  if (settings.fallback === 'Round-Robin') {
    const everyone = distinct(roster.filter(isAvailable).map(entry => entry.person), personKey)
      .sort((a, b) => compareText(personKey(a), personKey(b)));
    const next = byTurn(everyone, ticketId);
    return next ? { agent: next, source: 'roundRobin', problem } : { source: 'none', problem };
  }
  if (settings.fallback === 'Supervisor') {
    const next = byTurn(settings.fallbackSupervisors, ticketId);
    return next ? { agent: next, source: 'supervisor', problem } : { source: 'none', problem };
  }
  return { source: 'none', problem };
}

/**
 * The requester's browser creates the ticket and then assigns it. If it closes in between, a staff browser finishes
 * the work. The audit log tells this apart from a ticket that staff put back into the queue on purpose.
 */
export function needsAutomaticAssignment(
  ticket: Pick<IRuleTicket, 'status' | 'assignedAgent' | 'mergedIntoId'>, auditActions: AuditAction[]
): boolean {
  return ticket.status === 'New' && !ticket.assignedAgent && !isLinked(ticket)
    && auditActions.indexOf('Assigned') < 0 && auditActions.indexOf('Unassigned') < 0;
}

/** May this person give the ticket to somebody else? */
export function mayHandOver(ticket: IRuleTicket, actor: IActor): boolean {
  return isOpen(ticket) && !isLinked(ticket)
    && (actor.role === 'supervisor' || (actor.role === 'agent' && samePerson(ticket.assignedAgent, actor)));
}

/**
 * Supervisors assign and reassign everybody. Agents take a free ticket for themselves (category and sub-category
 * must be set) or hand over a ticket of their own.
 */
export function checkAssignment(
  ticket: IRuleTicket, to: IRulePerson, actor: IActor,
  /** False when the category has no active sub-categories, so that there is nothing to choose. */
  hasSubCategories: boolean = true
): RuleCheck {
  if (!isStaff(actor)) {
    return refuse('role');
  }
  if (!isOpen(ticket)) {
    return refuse('transition');
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  if (samePerson(ticket.assignedAgent, to)) {
    return refuse('sameAgent');
  }
  if (mayHandOver(ticket, actor)) {
    return { allowed: true };
  }
  if (ticket.assignedAgent || !samePerson(to, actor)) {
    return refuse('role');
  }
  if (!ticket.categoryName) {
    return refuse('categoryRequired');
  }
  return ticket.subCategoryName || !hasSubCategories ? { allowed: true } : refuse('subCategoryRequired');
}

/**
 * Another agent does not end an escalation and is no answer from the requester: these two statuses stay, with their
 * place in the queues and, for a waiting ticket, its stopped clock. The sample set every ticket to Assigned.
 */
const KEPT_STATUSES: readonly TicketStatus[] = ['Escalated', 'Pending'];

export function planAssignment(
  ticket: IRuleTicket, to: IRulePerson, actor: IActor, calendar: WorkingCalendar, now: Date, hasSubCategories: boolean = true
): PlanResult {
  const check = checkAssignment(ticket, to, actor, hasSubCategories);
  if (!check.allowed) {
    return check;
  }
  const change = KEPT_STATUSES.indexOf(ticket.status) >= 0
    ? { assignedAt: now.toISOString(), assignedAgent: to }
    : { ...statusFields(ticket, 'Assigned', calendar, now), assignedAgent: to };
  const previous = ticket.assignedAgent ? ticket.assignedAgent.name : '';
  return { allowed: true, change, audit: [fieldAudit(ticket, 'Assigned Agent', previous, to.name, 'Assigned')] };
}

/** What the system writes when the rotation has chosen an agent for a new ticket. */
export function planAutomaticAssignment(
  ticket: IRuleTicket, choice: IAssignmentChoice, calendar: WorkingCalendar, now: Date
): PlanResult {
  if (!choice.agent) {
    return refuse('agentRequired');
  }
  const change = { ...statusFields(ticket, 'Assigned', calendar, now), assignedAgent: choice.agent };
  const audit = fieldAudit(ticket, 'Assigned Agent', '', choice.agent.name, 'Assigned');
  audit.details += ` Automatic assignment (${choice.source}).`;
  return { allowed: true, change, audit: [audit] };
}

/** Agents give back their own tickets; supervisors every ticket. */
export function checkUnassignment(ticket: IRuleTicket, actor: IActor): RuleCheck {
  if (!isStaff(actor) || (actor.role === 'agent' && !samePerson(ticket.assignedAgent, actor))) {
    return refuse('role');
  }
  if (!isOpen(ticket)) {
    return refuse('transition');
  }
  if (isLinked(ticket)) {
    return refuse('linkedTicket');
  }
  return ticket.assignedAgent ? { allowed: true } : refuse('nothingChanged');
}

export function planUnassignment(
  ticket: IRuleTicket, actor: IActor, calendar: WorkingCalendar, now: Date
): PlanResult {
  const check = checkUnassignment(ticket, actor);
  if (!check.allowed) {
    return check;
  }
  const previous = ticket.assignedAgent ? ticket.assignedAgent.name : '';
  return {
    allowed: true,
    change: unassignedFields(ticket, calendar, now),
    audit: [fieldAudit(ticket, 'Assigned Agent', previous, '', 'Unassigned')]
  };
}

/** An agent who answers a ticket without an agent takes it over. */
export function replyTakesOver(ticket: IRuleTicket, actor: IActor): boolean {
  return actor.role === 'agent' && !ticket.assignedAgent && isOpen(ticket) && !isLinked(ticket);
}
