/**
 * Which staff are told what. The result is data: rows for HD_Notification. Nothing is written here.
 *
 * - Agents get one row each, supervisors one row for the role.
 * - Requesters get no row, because staff rows are not readable for them: their bell comes from the public thread.
 */
import type { WorkingCalendar } from './calendar';
import { STANDARD_TEXTS } from './notificationTexts';
import type { NotificationTexts, StaffEvent } from './notificationTexts';
import type { NotificationEvent } from './notificationTypes';
import type { INotificationSettings } from './settings';
import { slaState } from './sla';
import type { SlaTicket } from './sla';
import { samePerson } from './text';
import type { IActor, IRulePerson, IRuleTicket, Role, TicketStatus } from './types';

export type NotifiedTicket = Pick<IRuleTicket, 'id' | 'number' | 'requester' | 'assignedAgent'>;

export interface INotifiedArticle {
  id: number;
  title: string;
  author: IRulePerson;
}

/** What happened. */
export type Occurrence =
  | { kind: 'created'; ticket: NotifiedTicket; availableAgents: IRulePerson[] }
  /** `isAutomatic`: chosen by the rotation, not by the person whose browser did it. */
  | { kind: 'assigned'; ticket: NotifiedTicket; isAutomatic?: boolean }
  | { kind: 'reply' | 'attachment' | 'internalNote'; ticket: NotifiedTicket }
  | { kind: 'reopened'; ticket: NotifiedTicket }
  | { kind: 'escalated'; ticket: NotifiedTicket }
  | { kind: 'merged'; primary: NotifiedTicket; children: NotifiedTicket[] }
  | { kind: 'sla'; ticket: NotifiedTicket; event: 'SLA Warning' | 'SLA Breached' }
  | { kind: 'articleDraft' | 'articleSubmitted' | 'articleResubmitted' | 'articleApproved' | 'articleWithdrawn';
      article: INotifiedArticle }
  | { kind: 'articleRejected'; article: INotifiedArticle; reason: string }
  | { kind: 'answerReported' };

export interface INotificationRow {
  event: StaffEvent;
  message: string;
  ticketId?: number;
  articleId?: number;
  recipient: { person: IRulePerson } | { role: Role };
}

export interface INotificationContext {
  actor: IActor;
  settings: INotificationSettings;
  texts?: NotificationTexts;
}

type Audience = { reader: 'agent'; person: IRulePerson } | { reader: 'supervisor'; person?: undefined };

/** One message before the switches in the settings are applied. */
interface IDelivery {
  event: StaffEvent;
  audience: Audience;
  ticket?: NotifiedTicket;
  article?: INotifiedArticle;
  oldStatus?: TicketStatus;
  newStatus?: TicketStatus;
  /** Extra line below the message, such as the reason for a rejection. */
  detail?: string;
  /** Nobody is told about the own action, except by a confirmation or when the app did it in this person's browser. */
  evenToActor?: boolean;
}

const SUPERVISORS: Audience = { reader: 'supervisor' };

function toAgent(ticket: NotifiedTicket): Audience[] {
  return ticket.assignedAgent ? [{ reader: 'agent', person: ticket.assignedAgent }] : [];
}

function each(
  event: StaffEvent, audiences: Audience[], ticket: NotifiedTicket, extra: Partial<IDelivery> = {}
): IDelivery[] {
  return audiences.map(audience => ({ event, audience, ticket, ...extra }));
}

/** Staff who did not write themselves; an internal note stays between agent and supervisors. */
function conversation(event: StaffEvent, ticket: NotifiedTicket, author: Role): IDelivery[] {
  const audiences = author === 'supervisor' ? toAgent(ticket)
    : author === 'agent' || event === 'Internal Note' ? [SUPERVISORS] : toAgent(ticket).concat(SUPERVISORS);
  return each(event, audiences, ticket);
}

function deliveriesFor(occurrence: Occurrence, actor: IActor): IDelivery[] {
  switch (occurrence.kind) {
    case 'created': {
      const { ticket, availableAgents } = occurrence;
      return ticket.assignedAgent
        ? each('Assigned', toAgent(ticket), ticket, { oldStatus: 'New', newStatus: 'Assigned', evenToActor: true })
        : each('UnAssigned', [SUPERVISORS].concat(
          availableAgents.map((person): Audience => ({ reader: 'agent', person }))), ticket, { newStatus: 'New' });
    }
    case 'assigned':
      return each('Assigned', toAgent(occurrence.ticket), occurrence.ticket,
        { newStatus: 'Assigned', evenToActor: occurrence.isAutomatic });
    case 'reply':
      return conversation('Reply', occurrence.ticket, actor.role);
    case 'attachment':
      return conversation('Attachment', occurrence.ticket, actor.role);
    case 'internalNote':
      return conversation('Internal Note', occurrence.ticket, actor.role);
    case 'reopened':
      return each('Reopened', toAgent(occurrence.ticket), occurrence.ticket, { oldStatus: 'Resolved', newStatus: 'New' });
    case 'escalated':
      return each('Escalated', [SUPERVISORS].concat(toAgent(occurrence.ticket)), occurrence.ticket,
        { newStatus: 'Escalated' });
    case 'merged': {
      const { primary, children } = occurrence;
      const detail = children.map(child => child.number).join(', ');
      return each('Merged', toAgent(primary).concat(SUPERVISORS), primary, { detail });
    }
    case 'sla':
      return each(occurrence.event, toAgent(occurrence.ticket).concat(SUPERVISORS), occurrence.ticket,
        { evenToActor: true });
    case 'articleSubmitted':
      return [{ event: 'Submitted for Approval', audience: SUPERVISORS, article: occurrence.article }];
    case 'articleResubmitted':
      return [{ event: 'Resubmitted', audience: SUPERVISORS, article: occurrence.article }];
    case 'articleDraft':
      return [{ ...toAuthor('Draft Created', occurrence.article), evenToActor: true }];
    case 'articleApproved':
      return [toAuthor('Approved / Published', occurrence.article)];
    case 'articleRejected':
      return [{ ...toAuthor('Rejected / Returned', occurrence.article), detail: occurrence.reason }];
    case 'articleWithdrawn':
      return [toAuthor('Withdrawn', occurrence.article)];
    case 'answerReported':
      return [{ event: 'AI answer reported', audience: SUPERVISORS }];
  }
}

function toAuthor(event: StaffEvent, article: INotifiedArticle): IDelivery {
  return { event, audience: { reader: 'agent', person: article.author }, article };
}

export const PLACEHOLDERS: readonly string[] = [
  'Ticket ID', 'Display Name', 'Old Status', 'New Status', 'Agent Name', 'KB ID', 'KB Article Title', 'Author Name',
  'Approver Name'
];

type PlaceholderValues = { [name: string]: string | undefined };

/**
 * Placeholders that have a value for every reader of this event. The others would leave a gap; "Display Name" is the
 * person who receives the message, so it is empty in rows for the whole role of supervisors.
 */
export function placeholdersFor(event: StaffEvent): readonly string[] {
  switch (event) {
    case 'AI answer reported':
      return [];
    case 'Draft Created': case 'Submitted for Approval': case 'Resubmitted':
      return event === 'Draft Created' ? ['KB ID', 'KB Article Title', 'Author Name', 'Display Name'] : ['KB ID', 'KB Article Title', 'Author Name'];
    case 'Approved / Published': case 'Rejected / Returned': case 'Withdrawn':
      return ['KB ID', 'KB Article Title', 'Author Name', 'Approver Name', 'Display Name'];
    case 'Reopened':
      return ['Ticket ID', 'Display Name', 'Agent Name', 'Old Status', 'New Status'];
    case 'Assigned':
      return ['Ticket ID', 'Display Name', 'Agent Name'];
    case 'UnAssigned':
      return ['Ticket ID'];
    default:
      return ['Ticket ID', 'Agent Name'];
  }
}

const PLACEHOLDER = /\[([A-Za-z][A-Za-z ]*)\]/g;

/** Replaces all placeholders in one pass, so an inserted value is never read as a placeholder. Result: plain text. */
export function fillPlaceholders(template: string, values: { [name: string]: string | undefined }): string {
  return template.replace(PLACEHOLDER, (whole: string, name: string) => {
    const known = PLACEHOLDERS.filter(item => item.toLowerCase() === name.trim().toLowerCase())[0];
    return known ? values[known] || '' : whole;
  });
}

/** Placeholders in a text that nobody fills. The Notifications screen shows them before saving. */
export function unknownPlaceholders(template: string): string[] {
  const known = PLACEHOLDERS.map(item => item.toLowerCase());
  return (template.match(PLACEHOLDER) || []).filter(item => known.indexOf(item.slice(1, -1).trim().toLowerCase()) < 0);
}

/** Readable form of a status; "InProgress" is a stored value and not a word. */
function statusLabel(status: TicketStatus | undefined): string {
  return status === 'InProgress' ? 'In Progress' : status || '';
}

function valuesFor({ ticket, article, audience, oldStatus, newStatus }: IDelivery, context: INotificationContext): PlaceholderValues {
  return {
    'Ticket ID': ticket && ticket.number,
    'Display Name': audience.person && audience.person.name,
    'Old Status': statusLabel(oldStatus),
    'New Status': statusLabel(newStatus),
    'Agent Name': ticket && ticket.assignedAgent && ticket.assignedAgent.name,
    'KB ID': article && `KB-${article.id}`,
    'KB Article Title': article && article.title,
    'Author Name': article && article.author.name,
    'Approver Name': context.actor.name
  };
}

function messageFor(delivery: IDelivery, context: INotificationContext): string {
  const own = context.settings.rules[delivery.event].message.trim();
  const template = own || (context.texts || STANDARD_TEXTS)[delivery.event];
  const text = fillPlaceholders(template, valuesFor(delivery, context)).trim();
  return delivery.detail ? `${text}\n${delivery.detail}` : text;
}

export function planNotifications(occurrence: Occurrence, context: INotificationContext): INotificationRow[] {
  return deliveriesFor(occurrence, context.actor)
    .filter(({ event, audience: { person }, evenToActor }) =>
      context.settings.rules[event].active && !(person && !evenToActor && samePerson(person, context.actor)))
    .map(delivery => ({
      event: delivery.event,
      message: messageFor(delivery, context),
      ticketId: delivery.ticket && delivery.ticket.id,
      articleId: delivery.article && delivery.article.id,
      recipient: delivery.audience.person ? { person: delivery.audience.person } : { role: delivery.audience.reader }
    }));
}

/** What a requester's own browser writes for staff. Any other message from a person who is not staff was made by hand. */
const REQUESTER_EVENTS: readonly NotificationEvent[] = [
  'UnAssigned', 'Assigned', 'Reply', 'Attachment', 'Closed', 'Reopened', 'Escalated', 'AI answer reported'
];

export function requesterCanCause(event: NotificationEvent): boolean {
  return REQUESTER_EVENTS.indexOf(event) >= 0;
}

export interface ISlaAlert {
  ticketId: number;
  event: 'SLA Warning' | 'SLA Breached';
}

/** Alerts that are due and were not sent yet. `sent` comes from HD_Notification, so any staff browser can check. */
export function dueSlaAlerts(
  tickets: (SlaTicket & { id: number })[], sent: { ticketId?: number; event: NotificationEvent }[],
  calendar: WorkingCalendar, now: Date
): ISlaAlert[] {
  const done: { [key: string]: boolean } = {};
  sent.forEach(row => { done[`${row.ticketId}|${row.event}`] = true; });
  const alerts: ISlaAlert[] = [];
  tickets.forEach(ticket => {
    const state = slaState(ticket, calendar, now);
    if (state === 'AtRisk' || state === 'Breached') {
      const event = state === 'Breached' ? 'SLA Breached' : 'SLA Warning';
      if (!done[`${ticket.id}|${event}`]) {
        done[`${ticket.id}|${event}`] = true;
        alerts.push({ ticketId: ticket.id, event });
      }
    }
  });
  return alerts;
}
