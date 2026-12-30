import { mergedChildAudit, mergedPrimaryAudit } from './audit';
import type { ITicketLink, MainTicket } from './links';
import { mirrorFields } from './links';
import type { ITrustedFields } from './provenance';
import type { IMergeSettings } from './settings';
import { isLinked, isOpen } from './sla';
import { isStaff, refuse } from './status';
import { refNumber } from './text';
import type { IActor, IAuditDraft, IRefusal, IRuleTicket, ITicketChange, RuleCheck, RuleReason } from './types';

export const MERGE_REASON_MIN_LENGTH = 10;

/** Only open tickets that are not linked yet. Resolved tickets have to be reopened first. */
export function checkMergeable(ticket: Pick<IRuleTicket, 'status' | 'mergedIntoId'>): RuleCheck {
  if (isLinked(ticket)) {
    return refuse('mergeAlreadyLinked');
  }
  if (ticket.status === 'Resolved') {
    return refuse('mergeResolved');
  }
  if (ticket.status === 'Spam') {
    return refuse('mergeSpam');
  }
  return isOpen(ticket) ? { allowed: true } : refuse('mergeFinished');
}

export interface IMergeRequest {
  primary: IRuleTicket & MainTicket;
  /** Tickets to link to the primary ticket. */
  others: IRuleTicket[];
  /** Rows of HD_TicketLinks whose main ticket is the primary ticket or one of the others. */
  links: ITicketLink[];
  reason: string;
  /** Which fields of the primary ticket staff wrote; by default all. */
  trust?: ITrustedFields;
}

export interface IMergePlan {
  allowed: true;
  /** New rows for HD_TicketLinks. Write them first; then copy comments, notes and files. */
  newLinks: ITicketLink[];
  /** Linked tickets of the merged tickets: their link row and `mergedIntoId` now name the primary ticket. */
  movedTicketIds: number[];
  children: { ticketId: number; change: ITicketChange }[];
  primaryChange: ITicketChange;
  audit: IAuditDraft[];
}

export interface IMergeProblem extends IRefusal {
  /** The ticket that cannot take part; missing when the problem concerns the whole group. */
  ticketId?: number;
}

export interface IMergeCheckResult {
  problems: IMergeProblem[];
  /** Linked tickets the primary ticket has after the merge. */
  linkedAfter: number;
}

function without(tickets: IRuleTicket[], primaryId: number): IRuleTicket[] {
  const ids = tickets.map(ticket => ticket.id);
  return tickets.filter((ticket, index) => ticket.id !== primaryId && ids.indexOf(ticket.id) === index);
}

/** All reasons against a merge, for the merge dialog. `request.reason` is checked in `planMerge` only. */
export function checkMerge(
  request: Pick<IMergeRequest, 'primary' | 'others' | 'links'>, actor: IActor, settings: IMergeSettings
): IMergeCheckResult {
  const problems: IMergeProblem[] = [];
  const add = (reason: RuleReason, ticketId?: number): void => {
    problems.push({ allowed: false, reason, ticketId });
  };
  const others = without(request.others, request.primary.id);
  if (!isStaff(actor)) {
    add('role');
  }
  if (!settings.enabled) {
    add('mergeDisabled');
  }
  if (others.length === 0) {
    add('mergeTooFewTickets');
  }
  ([request.primary] as IRuleTicket[]).concat(others).forEach(ticket => {
    const check = checkMergeable(ticket);
    if (!check.allowed) {
      add(check.reason, ticket.id);
    }
  });
  const taking = others.map(ticket => ticket.id).concat(request.primary.id);
  const linkedAfter = others.length
    + request.links.filter(link => link.isOpen && taking.indexOf(link.primaryTicketId) >= 0).length;
  if (settings.maxPerGroup >= 2 && 1 + linkedAfter > settings.maxPerGroup) {
    add('mergeGroupFull');
  }
  return { problems, linkedAfter };
}

export function planMerge(
  request: IMergeRequest, actor: IActor, settings: IMergeSettings, now: Date
): IMergePlan | IMergeProblem {
  const { primary } = request;
  const check = checkMerge(request, actor, settings);
  if (check.problems.length > 0) {
    return check.problems[0];
  }
  const reason = request.reason.trim();
  if (reason.length < MERGE_REASON_MIN_LENGTH) {
    return refuse('mergeReasonTooShort');
  }
  const others = without(request.others, primary.id);
  const otherIds = others.map(ticket => ticket.id);
  const mirror = mirrorFields(primary, request.trust);
  const newLinks = others.map((ticket): ITicketLink => ({
    primaryTicketId: primary.id,
    linkedTicketId: ticket.id,
    kind: 'merge',
    linkedAt: now.toISOString(),
    mirroredStatus: primary.status,
    isOpen: true
  }));
  return {
    allowed: true,
    newLinks,
    movedTicketIds: request.links
      .filter(link => link.isOpen && otherIds.indexOf(link.primaryTicketId) >= 0)
      .map(link => link.linkedTicketId || 0)
      .filter(id => id > 0),
    children: others.map(ticket => ({
      ticketId: ticket.id,
      change: { ...mirror, mergedIntoId: primary.id, mergedCount: 0, dueAt: null, pendingSince: null }
    })),
    primaryChange: { mergedCount: check.linkedAfter },
    audit: others
      .map(ticket => mergedChildAudit(ticket, primary, reason))
      .concat(mergedPrimaryAudit(primary, otherIds, reason))
  };
}

/** Value of `CopiedFrom` on a copied comment; the same text is never copied twice. */
export function copiedFromMark(ticketId: number, commentId: number): string {
  return `${refNumber(ticketId)}#${commentId}`;
}

/** Copied files keep their name behind the number of the ticket they came from. */
export function copiedFileName(fromTicketId: number, fileName: string): string {
  return `[${refNumber(fromTicketId)}]-${fileName}`;
}
