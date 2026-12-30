import { HOUR, timeOf } from './calendar';
import type { WorkingCalendar } from './calendar';
import type { SlaTargets } from './settings';
import type { IRuleTicket, SlaState, TicketPriority, TicketStatus } from './types';

/** Share of the working time after which a ticket counts as "at risk". */
export const AT_RISK_SHARE = 0.75;

export const FINISHED_STATUSES: readonly TicketStatus[] = ['Resolved', 'Closed', 'Merged'];

export function isFinished(ticket: Pick<IRuleTicket, 'status'>): boolean {
  return FINISHED_STATUSES.indexOf(ticket.status) >= 0;
}

/** Somebody still has to work on it: neither finished nor spam. */
export function isOpen(ticket: Pick<IRuleTicket, 'status'>): boolean {
  return !isFinished(ticket) && ticket.status !== 'Spam';
}

/** Creation time plus the target of the priority, on the clock of that priority. Undefined when the calendar has no working time. */
export function dueDate(
  createdAt: string | Date, priority: TicketPriority, targets: SlaTargets, calendar: WorkingCalendar, kind: 'firstReply' | 'solve' = 'solve'
): string | undefined {
  const { value, unit } = targets[priority][kind];
  const clock = calendar.forPriority(priority);
  const from = timeOf(createdAt);
  if (!(value > 0)) {
    return undefined;
  }
  return toIso(unit === 'days' ? clock.addWorkingDays(from, value) : clock.addWorkingTime(from, value * (unit === 'hours' ? HOUR : HOUR / 60)));
}

/** A linked ticket mirrors its main ticket: it has no due date and is left out of queues and reports. */
export function isLinked(ticket: Pick<IRuleTicket, 'mergedIntoId'>): boolean {
  return !!ticket.mergedIntoId;
}

export type SlaTicket = Pick<IRuleTicket, 'status' | 'priority' | 'createdAt' | 'dueAt' | 'mergedIntoId'>;

/** Used share of the working time between creation and due date: 0 to 1, more than 1 after the due date. */
export function slaUsage(ticket: SlaTicket, calendar: WorkingCalendar, now: Date): number {
  return usedShare(ticket.createdAt, ticket.dueAt, calendar.forPriority(ticket.priority), now);
}

function usedShare(createdAt: string, dueAt: string | undefined, clock: WorkingCalendar, now: Date): number {
  const created = timeOf(createdAt);
  const total = clock.workingTimeBetween(created, timeOf(dueAt));
  return total > 0 ? Math.max(0, clock.workingTimeBetween(created, now.getTime()) / total) : 0;
}

export function slaState(ticket: SlaTicket, calendar: WorkingCalendar, now: Date): SlaState {
  if (!isOpen(ticket) || isLinked(ticket)) {
    return 'None';
  }
  const due = timeOf(ticket.dueAt);
  if (isNaN(due)) {
    return 'Unconfigured';
  }
  if (ticket.status === 'Pending') {
    return 'Paused';
  }
  if (now.getTime() > due) {
    return 'Breached';
  }
  return slaUsage(ticket, calendar, now) >= AT_RISK_SHARE ? 'AtRisk' : 'OnTrack';
}

/**
 * New due date after a pause: the old one moved by the working time of the pause. A pause is the time in Pending,
 * or in Resolved when a ticket is reopened. Returns the old date when nothing has to change. A ticket that was late
 * before the pause stays late.
 */
export function dueAfterPause(
  dueAt: string | undefined, pausedSince: string | undefined, calendar: WorkingCalendar, now: Date
): string | undefined {
  const waited = calendar.workingTimeBetween(timeOf(pausedSince), now.getTime());
  if (!dueAt || waited <= 0) {
    return dueAt;
  }
  return toIso(calendar.addWorkingTime(timeOf(dueAt), waited)) || dueAt;
}

/** Waiting for an agent, for the first response of the agent, or for the solution. */
export type DelayCause = 'assignment' | 'response' | 'resolution';

/** Turnaround time of a ticket in working minutes. */
export interface ITurnaround {
  /** From the creation to the solution, or until now. A ticket that waits for the requester stands still. */
  elapsedMinutes: number;
  /** From the creation to the due date. Undefined for a ticket without a due date. */
  targetMinutes?: number;
  /** Finished tickets with a target only. */
  isMet?: boolean;
  /** Where most of the time went. Only when the target was or will be missed. */
  delay?: DelayCause;
}

export interface ISlaResult {
  state: SlaState;
  /** Undefined for spam and linked tickets, and where it is not needed. */
  tat?: ITurnaround;
  /** Working minutes left; negative when overdue. Undefined for the states None and Unconfigured. */
  remainingMinutes?: number;
  /** 0 to 100, more than 100 when overdue. */
  usedPercent?: number;
  /** Until somebody of the helpdesk has answered for the first time. */
  firstReply?: { state: 'OnTrack' | 'AtRisk' | 'Breached'; remainingMinutes: number };
}

/** The clock of the first reply. It stops for good with that reply, and it does not run for finished or linked tickets. */
function firstReplyInfo(ticket: SlaTicket & Pick<IRuleTicket, 'firstReplyDueAt' | 'firstReplyAt'>, clock: WorkingCalendar, now: Date): ISlaResult['firstReply'] {
  const due = timeOf(ticket.firstReplyDueAt);
  if (isNaN(due) || ticket.firstReplyAt || !isOpen(ticket) || isLinked(ticket)) {
    return undefined;
  }
  const isLate = now.getTime() > due;
  return {
    state: isLate ? 'Breached' : usedShare(ticket.createdAt, ticket.firstReplyDueAt, clock, now) >= AT_RISK_SHARE ? 'AtRisk' : 'OnTrack',
    remainingMinutes: Math.round(clock.workingTimeBetween(now.getTime(), due) / 60000)
  };
}

/** Whether the first reply came in time. Undefined for a ticket without a target or without an answer. */
export function firstReplyMet(ticket: Pick<IRuleTicket, 'firstReplyDueAt' | 'firstReplyAt'>): boolean | undefined {
  return ticket.firstReplyDueAt && ticket.firstReplyAt ? timeOf(ticket.firstReplyAt) <= timeOf(ticket.firstReplyDueAt) : undefined;
}

export function slaInfo(ticket: SlaTicket & Pick<IRuleTicket, 'firstReplyDueAt' | 'firstReplyAt'>, calendar: WorkingCalendar, now: Date): ISlaResult {
  const state = slaState(ticket, calendar, now);
  const clock = calendar.forPriority(ticket.priority);
  const firstReply = firstReplyInfo(ticket, clock, now);
  if (state === 'None' || state === 'Unconfigured') {
    return firstReply ? { state, firstReply } : { state };
  }
  return {
    state,
    ...(firstReply ? { firstReply } : {}),
    remainingMinutes: Math.round(clock.workingTimeBetween(now.getTime(), timeOf(ticket.dueAt)) / 60000),
    usedPercent: Math.round(slaUsage(ticket, calendar, now) * 100)
  };
}

export function turnaround(
  ticket: SlaTicket & Pick<IRuleTicket, 'resolvedAt' | 'closedAt' | 'pendingSince' | 'assignedAt' | 'firstReplyAt'>, calendar: WorkingCalendar, now: Date
): ITurnaround | undefined {
  const isDone = isFinished(ticket);
  const end = isDone ? timeOf(ticket.resolvedAt || ticket.closedAt)
    : ticket.status === 'Pending' && ticket.pendingSince ? timeOf(ticket.pendingSince) : now.getTime();
  if (isLinked(ticket) || ticket.status === 'Spam' || isNaN(end)) {
    return undefined;
  }
  const clock = calendar.forPriority(ticket.priority);
  const created = timeOf(ticket.createdAt);
  const minutes = (to: number): number => Math.max(0, Math.round(clock.workingTimeBetween(created, to) / 60000));
  const elapsedMinutes = minutes(end);
  if (isNaN(timeOf(ticket.dueAt))) {
    return { elapsedMinutes };
  }
  const isLate = isDone ? finishedLate(ticket) : end > timeOf(ticket.dueAt);
  return {
    elapsedMinutes, targetMinutes: minutes(timeOf(ticket.dueAt)), ...(isDone ? { isMet: !isLate } : {}),
    ...(isLate ? { delay: delayCause(ticket, clock, end) } : {})
  };
}

/** The longest of the three parts of the time. */
export function delayCause(ticket: Pick<IRuleTicket, 'createdAt' | 'assignedAt' | 'firstReplyAt'>, clock: WorkingCalendar, end: number): DelayCause {
  const until = (value: string | undefined, start: number): number => {
    const time = timeOf(value);
    return isNaN(time) ? end : Math.min(end, Math.max(start, time));
  };
  const created = timeOf(ticket.createdAt);
  const assigned = until(ticket.assignedAt, created);
  const answered = until(ticket.firstReplyAt, assigned);
  const parts: [DelayCause, number][] = [
    ['assignment', clock.workingTimeBetween(created, assigned)], ['response', clock.workingTimeBetween(assigned, answered)], ['resolution', clock.workingTimeBetween(answered, end)]
  ];
  return parts.reduce((longest, part) => (part[1] > longest[1] ? part : longest))[0];
}

/** Due state and turnaround time together, for lists and the ticket page. */
export function ticketTimes(ticket: Parameters<typeof slaInfo>[0] & Parameters<typeof turnaround>[0], calendar: WorkingCalendar, now: Date): ISlaResult {
  const tat = turnaround(ticket, calendar, now);
  return { ...slaInfo(ticket, calendar, now), ...(tat ? { tat } : {}) };
}

/** True when a finished ticket was finished after its due date. The sample does not measure this. */
export function finishedLate(ticket: Pick<IRuleTicket, 'status' | 'dueAt' | 'resolvedAt' | 'closedAt'>): boolean {
  return isFinished(ticket) && timeOf(ticket.resolvedAt || ticket.closedAt) > timeOf(ticket.dueAt);
}

export function toIso(time: number | undefined): string | undefined {
  return time === undefined || isNaN(time) ? undefined : new Date(time).toISOString();
}
