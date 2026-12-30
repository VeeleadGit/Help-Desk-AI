import type { WorkingCalendar } from './calendar';
import { isFinished, isLinked, isOpen, slaState } from './sla';
import { samePerson } from './text';
import type { IActor, IRulePerson, IRuleTicket } from './types';

export type AgentQueue = 'mine' | 'unassigned' | 'others' | 'resolved';
export type SupervisorQueue = 'assigned' | 'unassigned' | 'breached' | 'resolved' | 'spam';

/** Queues of the agent. "resolved" holds the agent's own finished tickets. Linked tickets are in no queue. */
export function inAgentQueue(ticket: IRuleTicket, queue: AgentQueue, agent: IRulePerson): boolean {
  if (isLinked(ticket)) {
    return false;
  }
  const isOwn = samePerson(ticket.assignedAgent, agent);
  switch (queue) {
    case 'mine': return isOwn && isOpen(ticket);
    case 'unassigned': return !ticket.assignedAgent && isOpen(ticket);
    case 'others': return !!ticket.assignedAgent && !isOwn && isOpen(ticket);
    case 'resolved': return isOwn && isFinished(ticket);
  }
}

export function inSupervisorQueue(
  ticket: IRuleTicket, queue: SupervisorQueue, calendar: WorkingCalendar, now: Date
): boolean {
  if (isLinked(ticket)) {
    return false;
  }
  switch (queue) {
    case 'assigned': return !!ticket.assignedAgent && isOpen(ticket);
    case 'unassigned': return !ticket.assignedAgent && isOpen(ticket);
    case 'breached': return !!ticket.assignedAgent && slaState(ticket, calendar, now) === 'Breached';
    case 'resolved': return isFinished(ticket);
    case 'spam': return ticket.status === 'Spam';
  }
}

/** Requesters see their own tickets only; staff see all. SharePoint permissions enforce it, this is the second check. */
export function maySee(ticket: Pick<IRuleTicket, 'requester'>, actor: IActor): boolean {
  return actor.role !== 'requester' || samePerson(ticket.requester, actor);
}
