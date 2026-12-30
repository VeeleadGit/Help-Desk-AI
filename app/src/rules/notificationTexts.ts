/**
 * Standard texts, used while the administrator has not written an own text for an event.
 * They are an argument of `planNotifications`, so another language can be passed in from the localisation files.
 */
import type { NotificationEvent } from './notificationTypes';

/** Only requesters hear of these. Their bell shows the number of the ticket and who changed it, and no text of the settings. */
export type RequesterEvent = 'In Progress' | 'Pending Info' | 'Resolved' | 'Closed';
export const REQUESTER_ONLY_EVENTS: readonly RequesterEvent[] = ['In Progress', 'Pending Info', 'Resolved', 'Closed'];
export type StaffEvent = Exclude<NotificationEvent, RequesterEvent>;
export type NotificationTexts = Record<StaffEvent, string>;

export function isStaffEvent(event: NotificationEvent): event is StaffEvent {
  return (REQUESTER_ONLY_EVENTS as readonly NotificationEvent[]).indexOf(event) < 0;
}

export const STANDARD_TEXTS: NotificationTexts = {
  UnAssigned: 'Ticket [Ticket ID] is unassigned. Assignment required.',
  Assigned: 'Ticket [Ticket ID] has been assigned to you.',
  Reply: 'New reply on ticket [Ticket ID].',
  Attachment: 'A file was added to ticket [Ticket ID].',
  'Internal Note': 'New internal note on ticket [Ticket ID].',
  Merged: 'Other tickets were merged into ticket [Ticket ID].',
  Reopened: 'Ticket [Ticket ID] was reopened.',
  Escalated: 'Ticket [Ticket ID] was escalated. Immediate action required.',
  'SLA Warning': 'Ticket [Ticket ID] is approaching its due date. Action required.',
  'SLA Breached': 'Ticket [Ticket ID] is overdue. Immediate action required.',
  'Draft Created': 'Your draft "[KB Article Title]" was saved.',
  'Submitted for Approval': '[Author Name] submitted the article "[KB Article Title]" for approval.',
  Resubmitted: '[Author Name] revised the article "[KB Article Title]" and submitted it again.',
  'Approved / Published': 'Your article "[KB Article Title]" was approved and published by [Approver Name].',
  'Rejected / Returned': 'Your article "[KB Article Title]" was returned for revision by [Approver Name].',
  Withdrawn: 'The article "[KB Article Title]" was withdrawn by [Approver Name].',
  'AI answer reported': 'An assistant answer was reported. Review required.'
};
