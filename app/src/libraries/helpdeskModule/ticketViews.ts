import type { ITicket, TicketStatus } from '../../domain';
import { formatDateTime, priorityText, slaDetails, statusText, typeText } from '../../components/format';
import { helpdeskModuleStrings as strings, sharedStrings } from '../../loc';
import { plainText } from '../../rules';
import type { ISlaInfo } from '../../services/contracts';
import type { IRequestDetail, IRequestStep, IRequestSummary } from './types';

const FINISHED: readonly TicketStatus[] = ['Resolved', 'Closed', 'Merged', 'Spam'];
const isFinished = (ticket: ITicket): boolean => FINISHED.indexOf(ticket.status) >= 0;

const PROGRESS: Record<TicketStatus, number> = {
  New: 10, Assigned: 30, Pending: 45, InProgress: 60, Escalated: 60, Resolved: 90, Closed: 100, Merged: 100, Spam: 100
};
/** Index in the list of steps. */
const STEP: Record<TicketStatus, number> = {
  New: 0, Assigned: 1, InProgress: 2, Pending: 2, Escalated: 2, Resolved: 3, Closed: 4, Merged: 4, Spam: 4
};

function colorOf(ticket: ITicket, sla: ISlaInfo): IRequestSummary['statusColor'] {
  if (ticket.status === 'Resolved') {
    return 'green';
  }
  if (isFinished(ticket)) {
    return 'grey';
  }
  return sla.state === 'Breached' || ticket.status === 'Escalated' ? 'red' : 'amber';
}

function dueText(ticket: ITicket, sla: ISlaInfo): string {
  if (isFinished(ticket)) {
    return statusText(ticket.status);
  }
  switch (sla.state) {
    case 'Breached': return sharedStrings.slaBreached;
    case 'AtRisk': return sharedStrings.slaAtRisk;
    case 'Paused': return sharedStrings.slaPaused;
    case 'OnTrack': return slaDetails(sla.state, sla.remainingMinutes);
    default: return sharedStrings.slaUnconfigured;
  }
}

export function toSummary(ticket: ITicket, sla: ISlaInfo): IRequestSummary {
  return {
    referenceNumber: ticket.number,
    title: ticket.title,
    status: ticket.status,
    statusText: statusText(ticket.status),
    statusColor: colorOf(ticket, sla),
    submittedDate: ticket.createdAt,
    lastUpdated: ticket.modifiedAt,
    currentApprover: ticket.assignedAgent?.name,
    progressPercent: PROGRESS[ticket.status],
    priority: ticket.priority,
    slaStatus: dueText(ticket, sla),
    summaryLine: [ticket.categoryName, ticket.subCategoryName, priorityText(ticket.priority), ticket.assignedAgent?.name].filter(text => !!text).join(' \u00b7 '),
    requesterName: ticket.requester.name
  };
}

export function toFields(ticket: ITicket, sla: ISlaInfo): IRequestDetail['fields'] {
  return [
    { label: strings.fieldReference, value: ticket.number },
    { label: strings.fieldStatus, value: statusText(ticket.status) },
    { label: strings.fieldPriority, value: priorityText(ticket.priority) },
    { label: strings.fieldType, value: typeText(ticket.type) },
    { label: strings.fieldCategory, value: ticket.categoryName },
    { label: strings.fieldSubCategory, value: ticket.subCategoryName },
    { label: strings.fieldDescription, value: plainText(ticket.descriptionHtml) },
    { label: strings.fieldAgent, value: ticket.assignedAgent?.name ?? sharedStrings.unassigned },
    { label: strings.fieldCreated, value: formatDateTime(ticket.createdAt) },
    { label: strings.fieldChanged, value: formatDateTime(ticket.modifiedAt) },
    { label: strings.fieldDueState, value: isFinished(ticket) ? '' : dueText(ticket, sla) },
    { label: strings.fieldDue, value: formatDateTime(ticket.dueAt) },
    { label: strings.fieldResolved, value: isFinished(ticket) ? formatDateTime(ticket.resolvedAt) : '' },
    { label: strings.fieldSolution, value: isFinished(ticket) ? plainText(ticket.resolutionHtml) : '' },
    { label: strings.fieldEscalated, value: ticket.isEscalated ? sharedStrings.yes : '' }
  ].filter(field => field.value.trim().length > 0);
}

export function toTimeline(ticket: ITicket): IRequestStep[] {
  const reached = STEP[ticket.status];
  const agent = ticket.assignedAgent?.name;
  const wasAssigned = !!ticket.assignedAt || !!agent;
  const step = (index: number, name: string, meta: IRequestStep['meta'], skipped?: string): IRequestStep => {
    if (index > reached) {
      return { step: name, state: 'pending' };
    }
    if (skipped && index < reached) {
      return { step: name, state: 'skipped', meta: { reason: skipped } };
    }
    return { step: name, state: index === reached && index === 2 ? 'current' : 'done', meta: clean(meta) };
  };
  const last = step(4, strings.stepClosed, {
    date: ticket.closedAt, reason: ticket.status === 'Spam' ? strings.reasonSpam : ticket.status === 'Merged' ? strings.reasonMerged : undefined
  });
  return [
    step(0, strings.stepSubmitted, { by: ticket.requester.name, date: ticket.createdAt }),
    step(1, strings.stepAssigned, { by: agent, date: ticket.assignedAt }, wasAssigned ? undefined : strings.reasonNoAgent),
    step(2, strings.stepInProgress, { by: agent, date: ticket.inProgressAt }),
    step(3, strings.stepResolved, { by: agent, date: ticket.resolvedAt }, ticket.resolvedAt ? undefined : strings.reasonNoSolution),
    ticket.status === 'Spam' ? { ...last, state: 'rejected' } : last
  ];
}

function clean(meta: IRequestStep['meta']): IRequestStep['meta'] {
  const { by, date, reason } = meta ?? {};
  return by || date || reason ? { ...(by ? { by } : {}), ...(date ? { date } : {}), ...(reason ? { reason } : {}) } : undefined;
}

export function nextStage(status: TicketStatus): string | undefined {
  return [strings.nextTriage, strings.nextWork, strings.nextSolution, strings.nextClose][STEP[status]];
}
