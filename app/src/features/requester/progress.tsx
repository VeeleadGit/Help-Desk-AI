import * as React from 'react';
import { Badge, formatDate, StatusBadge } from '../../components';
import type { ITicket } from '../../domain';
import { format, requesterStrings as strings } from '../../loc';
import { finishedAt } from '../../rules';

/** What happens with a ticket, in one short sentence. */
export function progressText(ticket: ITicket): string {
  const agent = ticket.assignedAgent?.name;
  switch (ticket.status) {
    case 'Pending': return agent ? format(strings.rowReply, agent) : strings.rowReplyNobody;
    case 'Resolved':
    case 'Closed':
    case 'Merged': return format(strings.rowResolved, formatDate(finishedAt(ticket) ?? ticket.modifiedAt));
    default: return agent ? format(strings.rowWorking, agent) : strings.rowWaiting;
  }
}

export const RequesterStatus: React.FC<{ ticket: ITicket }> = ({ ticket }) => (
  ticket.status === 'Pending' ? <Badge tone="warning">{strings.replyNeeded}</Badge> : <StatusBadge status={ticket.status} />
);
