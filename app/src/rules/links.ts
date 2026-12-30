/**
 * Linked tickets (data model, section 5.1). A linked ticket belongs to another person and mirrors the *main ticket*
 * that agents work on. The staff-only list HD_TicketLinks is the source; `mergedIntoId` on the ticket is a copy that
 * requesters could change, so it never decides who receives a reply.
 */
import { timeOf } from './calendar';
import { ALL_TRUSTED, type ITrustedFields } from './provenance';
import { isOpen } from './sla';
import type { IRulePerson, IRuleTicket, ITicketChange, TicketStatus } from './types';

export type LinkKind = 'merge' | 'raisedFor';

/** One row of HD_TicketLinks. */
export interface ITicketLink {
  primaryTicketId: number;
  /** Missing until the person has confirmed a ticket that was raised for him or her. */
  linkedTicketId?: number;
  kind: LinkKind;
  expectedPerson?: IRulePerson;
  linkedAt: string;
  mirroredStatus: TicketStatus;
  isOpen: boolean;
}

export type MainTicket = Pick<IRuleTicket, 'status' | 'assignedAgent' | 'resolvedAt' | 'closedAt'>
  & { resolutionHtml: string };

/** Status of the linked ticket for a status of the main ticket. When the main ticket is closed, the link ends. */
export function mirroredStatus(main: TicketStatus): TicketStatus {
  return main === 'Closed' ? 'Merged' : main;
}

/**
 * Fields to write to every open linked ticket after a change of the main ticket. A solution or agent that the requester
 * of the main ticket wrote directly in SharePoint is left out: the linked ticket keeps what staff wrote last.
 */
export function mirrorFields(main: MainTicket, trust: Pick<ITrustedFields, 'solution' | 'agent'> = ALL_TRUSTED): ITicketChange {
  const change: ITicketChange = {
    status: mirroredStatus(main.status),
    resolvedAt: main.resolvedAt || null
  };
  if (trust.agent) {
    change.assignedAgent = main.assignedAgent || null;
  }
  if (trust.solution) {
    change.resolutionHtml = main.resolutionHtml;
  }
  if (main.status === 'Closed') {
    change.closedAt = main.closedAt;
  }
  return change;
}

export type LinkedAction = 'none' | 'closeMain' | 'endLink' | 'reopenMain' | 'resumeMain' | 'escalateMain' | 'restoreMirror';

/**
 * What a staff browser has to do when the status of a linked ticket is not the one staff wrote last.
 * Everything that is not an action of the requester is overwritten.
 */
export function linkedTicketAction(link: ITicketLink, currentStatus: TicketStatus): LinkedAction {
  const written = link.mirroredStatus;
  if (!link.isOpen || currentStatus === written) {
    return 'none';
  }
  if (written === 'Resolved' && (currentStatus === 'Closed' || currentStatus === 'Merged')) {
    return link.kind === 'raisedFor' ? 'closeMain' : 'endLink';
  }
  if (written === 'Resolved' && currentStatus === 'New') {
    return 'reopenMain';
  }
  // The person answered a ticket that waited for a reply (see `planAnswer`).
  if (written === 'Pending' && (currentStatus === 'InProgress' || currentStatus === 'New')) {
    return 'resumeMain';
  }
  return currentStatus === 'Escalated' && isOpen({ status: written }) ? 'escalateMain' : 'restoreMirror';
}

/**
 * Only the person the ticket was raised for confirms it. `createdBy` is SharePoint's own Created By of the new
 * ticket. User IDs are compared, never e-mail addresses.
 */
export function confirmsRaisedTicket(link: ITicketLink, createdBy: IRulePerson): boolean {
  return link.kind === 'raisedFor' && link.isOpen && !link.linkedTicketId
    && !!link.expectedPerson && link.expectedPerson.id > 0 && link.expectedPerson.id === createdBy.id;
}

/** After a merge the other person receives new replies only; a ticket raised for a person shows all of them. */
export function isReplyForLink(link: ITicketLink, replyAt: string): boolean {
  return !!link.linkedTicketId && link.isOpen && (link.kind === 'raisedFor' || timeOf(replyAt) >= timeOf(link.linkedAt));
}

/** Tickets whose public thread receives a staff reply: the main ticket and its open links. */
export function replyTargets(primaryTicketId: number, links: ITicketLink[], replyAt: string): number[] {
  const targets = [primaryTicketId];
  links.forEach(link => {
    if (link.primaryTicketId === primaryTicketId && link.linkedTicketId && isReplyForLink(link, replyAt)) {
      targets.push(link.linkedTicketId);
    }
  });
  return targets;
}

/** `mergedIntoId` as the link list says it should be; undefined when the ticket is not linked. */
export function expectedMainId(ticketId: number, links: ITicketLink[]): number | undefined {
  const link = links.filter(item => item.linkedTicketId === ticketId)[0];
  return link && link.primaryTicketId;
}
