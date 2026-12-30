/** Fictional people, groups, categories and settings. All names are invented; all addresses use example.com. */

export const SITE = {
  title: 'IT Helpdesk (sample data)',
  url: 'https://contoso.sharepoint.com/sites/it-helpdesk',
  timeZone: 'Etc/UTC',
  /** The sample is written for this moment. Run the demo on this clock, or shift the data with shift.mjs. */
  referenceNow: '2026-12-23T14:30:00.000Z',
};

const person = (Id, Title, JobTitle, Department) => ({
  Id,
  Title,
  EMail: `${Title.toLowerCase().replace(' ', '.')}@example.com`,
  JobTitle,
  Department,
});

export const USERS = [
  person(11, 'Amara Lindqvist', 'Accounts payable specialist', 'Finance'),
  person(12, 'Tomas Varga', 'Account manager', 'Sales'),
  person(13, 'Priya Nandakumar', 'HR adviser', 'Human Resources'),
  person(14, 'Owen Fairclough', 'Warehouse coordinator', 'Operations'),
  person(15, 'Lucia Ferrante', 'Content designer', 'Marketing'),
  person(16, 'Kenji Morioka', 'Mechanical engineer', 'Engineering'),
  person(17, 'Hanna Wozniak', 'Paralegal', 'Legal'),
  person(18, 'Samuel Adeyemi', 'Buyer', 'Procurement'),
  person(19, 'Elif Demirci', 'Customer service lead', 'Customer Service'),
  person(20, 'Noah Bergstrom', 'Facilities coordinator', 'Facilities'),
  person(21, 'Carla Mendez', 'Financial controller', 'Finance'),
  person(22, 'Viktor Halvorsen', 'Sales engineer', 'Sales'),
  person(31, 'Maya Thornbury', 'Network support engineer', 'IT'),
  person(32, 'Daniel Okafor', 'Support engineer', 'IT'),
  person(33, 'Ingrid Solheim', 'Identity and mail administrator', 'IT'),
  person(34, 'Rafael Costa', 'Field support technician', 'IT'),
  person(35, 'Yuki Tanabe', 'Field support technician', 'IT'),
  person(36, 'Peter Gallant', 'Support engineer (left the team)', 'IT'),
  person(41, 'Grace Whitcombe', 'Helpdesk manager', 'IT'),
  person(42, 'Imran Qureshi', 'Deputy helpdesk manager', 'IT'),
  person(51, 'Nadia Kowalczyk', 'Site owner', 'IT'),
  person(61, 'Felix Brandt', 'External auditor', 'Guest'),
];

/** `viaEntraGroup` lists members who are in the SharePoint group only through a nested Entra group. */
export const GROUPS = [
  { Id: 5, Title: 'HD-Requesters', members: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22], viaEntraGroup: [21] },
  { Id: 6, Title: 'HD-Agents', members: [31, 32, 33, 34, 35, 42], viaEntraGroup: [] },
  { Id: 7, Title: 'HD-Supervisors', members: [41, 42, 51], viaEntraGroup: [] },
  { Id: 3, Title: 'Site Owners', members: [51], viaEntraGroup: [] },
];

export const AGENTS = [
  [1, 31, 'Available', 'Network, Email and Calendar, Meeting Rooms', 12, true],
  [2, 32, 'Available', 'Software, Accounts and Access, Network', 15, true],
  [3, 33, 'Available', 'Accounts and Access, Email and Calendar, Software', 15, true],
  [4, 34, 'Busy', 'Hardware, Printing, Network', 10, true],
  [5, 35, 'Unavailable', 'Hardware, Printing', 10, true],
  [6, 36, 'Unavailable', 'Software', 10, false],
];

/** Moment from which an agent is not "Available", so that new tickets skip this person. */
export const NOT_AVAILABLE_FROM = { 34: '2026-12-23T09:00:00.000Z', 35: '2026-12-18T16:30:00.000Z', 36: '2026-09-30T16:00:00.000Z' };

/** One row per category, agent and stage. The first row of a name (lowest SortOrder) is the one tickets point to. */
export const CATEGORY_ROWS = [
  // Id, CategoryName, keywords, icon, SortOrder, active, default agent, stage, sub-categories (missing = all of the category)
  [1, 'Network', 'VPN, Wi-Fi, cable, internet, connection', 'NetworkTower', 10, true, 31, 1],
  [2, 'Network', 'VPN, Wi-Fi, cable, internet, connection', 'NetworkTower', 11, true, 32, 2],
  [3, 'Network', 'VPN, Wi-Fi, cable, internet, connection', 'NetworkTower', 12, true, 34, 3],
  [4, 'Accounts and Access', 'password, sign-in, authenticator, shared folder, permission', 'Permissions', 20, true, 33, 1, [4, 5, 6, 7]],
  [5, 'Accounts and Access', 'password, sign-in, authenticator, shared folder, permission', 'Permissions', 21, true, 32, 2, [6, 7]],
  [6, 'Hardware', 'laptop, monitor, dock, keyboard, headset', 'Devices3', 30, true, 34, 1],
  [7, 'Hardware', 'laptop, monitor, dock, keyboard, headset', 'Devices3', 31, true, 35, 2],
  [8, 'Software', 'install, licence, update, crash, spreadsheet', 'AppIconDefault', 40, true, 32, 1],
  [9, 'Software', 'install, licence, update, crash, spreadsheet', 'AppIconDefault', 41, true, 33, 2],
  [10, 'Email and Calendar', 'mailbox, calendar, distribution list, invitation', 'Mail', 50, true, 33, 1],
  [11, 'Email and Calendar', 'mailbox, calendar, distribution list, invitation', 'Mail', 51, true, 31, 2],
  [12, 'Printing', 'printer, scanner, toner, paper jam', 'Print', 60, true, 35, 1],
  [13, 'Printing', 'printer, scanner, toner, paper jam', 'Print', 61, true, 34, 2],
  [14, 'Meeting Rooms', 'room, projector, camera, booking', 'Room', 70, true, 31, 1],
  [15, 'Other', 'everything else', 'Help', 80, true, null, 1],
  [16, 'Fax Services', 'fax, retired service', 'Fax', 90, false, null, 1],
];

export const SUB_CATEGORIES = [
  [1, 'VPN', 1, true],
  [2, 'Wi-Fi', 1, true],
  [3, 'Wired Network', 1, true],
  [4, 'Password and Sign-in', 4, true],
  [5, 'Multi-factor Authentication', 4, true],
  [6, 'Shared Folder Access', 4, true],
  [7, 'New Starter', 4, true],
  [8, 'Laptop', 6, true],
  [9, 'Monitor and Dock', 6, true],
  [10, 'Accessories', 6, true],
  [11, 'Office Apps', 8, true],
  [12, 'Installation Request', 8, true],
  [13, 'Licence', 8, true],
  [14, 'Mailbox', 10, true],
  [15, 'Calendar', 10, true],
  [16, 'Distribution List', 10, true],
  [17, 'Printer Fault', 12, true],
  [18, 'Scanning', 12, true],
  [19, 'Room Equipment', 14, true],
  [20, 'Room Booking', 14, true],
  [21, 'General Question', 15, true],
  [22, 'Fax Line', 16, false],
];

export const SLA_CONFIG = {
  workStart: '09:00',
  workEnd: '18:00',
  workingDays: [1, 2, 3, 4, 5],
  holidays: ['2026-08-31', '2026-12-25', '2026-12-28', '2027-01-01'],
};
export const SLA_DAYS = { Critical: 1, High: 2, Medium: 3, Low: 5 };
export const ESCALATION = {
  requesterCanEscalate: { Critical: true, High: true, Medium: false, Low: false },
  rescheduleDays: 1,
};

/** Event name, switched on, message text. Events that only requesters see have a fixed text. */
export const NOTIFICATION_RULES = [
  ['UnAssigned', true, 'Ticket [Ticket ID] has no agent yet.'],
  ['Assigned', true, 'Ticket [Ticket ID] is assigned to you.'],
  ['Reply', true, 'New reply on ticket [Ticket ID] from [Display Name].'],
  ['Attachment', true, 'A file was added to ticket [Ticket ID].'],
  ['Internal Note', true, 'New internal note on ticket [Ticket ID].'],
  ['In Progress', true, ''],
  ['Pending Info', true, ''],
  ['Resolved', true, ''],
  ['Closed', true, ''],
  ['Merged', true, 'Ticket [Ticket ID] was merged with another ticket about the same problem.'],
  ['Reopened', true, 'Ticket [Ticket ID] was reopened by [Display Name].'],
  ['Escalated', true, 'Ticket [Ticket ID] was escalated.'],
  ['SLA Warning', true, 'Ticket [Ticket ID] is close to its due date.'],
  ['SLA Breached', true, 'Ticket [Ticket ID] has passed its due date.'],
  ['Draft Created', false, 'Article [KB Article Title] was saved as a draft.'],
  ['Submitted for Approval', true, 'Article [KB Article Title] by [Author Name] waits for approval.'],
  ['Resubmitted', true, 'Article [KB Article Title] was changed and waits for approval again.'],
  ['Approved / Published', true, 'Article [KB Article Title] was published by [Approver Name].'],
  ['Rejected / Returned', true, 'Article [KB Article Title] was returned with a comment.'],
  ['Withdrawn', true, 'Article [KB Article Title] was withdrawn.'],
  ['AI answer reported', true, 'A user reported an AI answer. Please review it.'],
];
