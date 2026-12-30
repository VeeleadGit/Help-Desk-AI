export type NotificationEvent =
  | 'UnAssigned' | 'Assigned' | 'Reply' | 'Attachment' | 'Internal Note' | 'In Progress' | 'Pending Info'
  | 'Resolved' | 'Closed' | 'Merged' | 'Reopened' | 'Escalated' | 'SLA Warning' | 'SLA Breached'
  | 'Draft Created' | 'Submitted for Approval' | 'Resubmitted' | 'Approved / Published' | 'Rejected / Returned'
  | 'Withdrawn' | 'AI answer reported';

/** Also the keys of `notification_rules`. "UnAssigned" is spelled as in the sample. */
export const NOTIFICATION_EVENTS: readonly NotificationEvent[] = [
  'UnAssigned', 'Assigned', 'Reply', 'Attachment', 'Internal Note', 'In Progress', 'Pending Info', 'Resolved',
  'Closed', 'Merged', 'Reopened', 'Escalated', 'SLA Warning', 'SLA Breached', 'Draft Created',
  'Submitted for Approval', 'Resubmitted', 'Approved / Published', 'Rejected / Returned', 'Withdrawn',
  'AI answer reported'
];
