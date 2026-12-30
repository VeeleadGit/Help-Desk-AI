import { checkUnassignment, mayHandOver } from './assignment';
import { checkEscalation } from './escalation';
import { checkMergeable } from './merge';
import { checkReopen } from './reopen';
import { checkFeedback } from './satisfaction';
import type { IEscalationSettings, IMergeSettings, IReopenSettings } from './settings';
import { isLinked, isOpen } from './sla';
import { checkStatusChange, isOwnOrStaff, isStaff, statusChoices } from './status';
import type { IActor, IRuleTicket, TicketStatus } from './types';

/** What the user may do with one ticket now. Screens hide or disable commands with it; services check again. */
export interface IAllowedActions {
  nextStatuses: TicketStatus[];
  canReply: boolean;
  canAddNote: boolean;
  canAssign: boolean;
  /** Take a free ticket. The category and sub-category may still have to be filled in. */
  canTakeOver: boolean;
  canUnassign: boolean;
  canEditClassification: boolean;
  canMerge: boolean;
  canEscalate: boolean;
  canResolve: boolean;
  canClose: boolean;
  canReopen: boolean;
  canRate: boolean;
  canCreateKnowledgeDraft: boolean;
}

export interface IActionSettings {
  escalation: IEscalationSettings;
  merge: IMergeSettings;
  reopening: IReopenSettings;
}

export function allowedActions(
  ticket: IRuleTicket, actor: IActor, settings: IActionSettings, now: Date
): IAllowedActions {
  const staff = isStaff(actor);
  const isActive = isOpen(ticket) || ticket.status === 'Resolved';
  const mayWork = staff && isOpen(ticket) && !isLinked(ticket);
  return {
    nextStatuses: statusChoices(ticket, actor),
    // Staff answer in the main ticket; its public replies reach the linked tickets.
    canReply: isActive && isOwnOrStaff(ticket, actor) && !(staff && isLinked(ticket)),
    canAddNote: staff && !isLinked(ticket),
    canAssign: mayHandOver(ticket, actor),
    canTakeOver: mayWork && actor.role === 'agent' && !ticket.assignedAgent,
    canUnassign: checkUnassignment(ticket, actor).allowed,
    canEditClassification: mayWork,
    canMerge: staff && settings.merge.enabled && checkMergeable(ticket).allowed,
    canEscalate: checkEscalation(ticket, actor, settings.escalation, now).allowed,
    canResolve: checkStatusChange(ticket, 'Resolved', actor).allowed,
    canClose: checkStatusChange(ticket, 'Closed', actor).allowed,
    canReopen: checkReopen(ticket, actor, now, settings.reopening).allowed,
    canRate: actor.role === 'requester' && checkFeedback(ticket, actor, {}).allowed,
    canCreateKnowledgeDraft: staff && (ticket.status === 'Resolved' || ticket.status === 'Closed')
  };
}
