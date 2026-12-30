import type { IsoDate } from './common';

/** Why the person who opened a ticket gets an e-mail: the ticket exists, somebody replied, or the status changed. */
export type RequesterNews = 'created' | 'reply' | 'Assigned' | 'In Progress' | 'Pending Info' | 'Resolved' | 'Closed';

/** One e-mail and what became of it. A row of the list HD_EmailLog, whose columns are the flags of the e-mail. */
export interface IEmailEntry {
  id: number;
  ticketId: number;
  event: RequesterNews;
  recipientEmail: string;
  isSent: boolean;
  /** How often the app tried. */
  attempts: number;
  sentAt?: IsoDate;
  failReason?: string;
}
