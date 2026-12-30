import type { ICategory, NotificationEvent } from '../../domain';
import { isLocalDate } from '../../rules';

/** Empty, or an address on the SharePoint host of the organisation. The same check as in the header of the app. */
export function isLogoAddress(address: string, origin: string): boolean {
  if (!address) {
    return true;
  }
  try {
    const url = new URL(address, origin);
    return url.protocol === 'https:' && url.origin === new URL(origin).origin && /^(https:\/\/|\/(?!\/))/i.test(address);
  } catch {
    return false;
  }
}

export interface IParsedList {
  valid: string[];
  invalid: string[];
}

function parseList(text: string, separator: RegExp, isValid: (entry: string) => boolean): IParsedList {
  const entries = text.split(separator).map(entry => entry.trim()).filter(Boolean);
  return {
    valid: distinct(entries.filter(isValid)),
    invalid: distinct(entries.filter(entry => !isValid(entry)))
  };
}

export function parseDates(text: string): IParsedList {
  return parseList(text, /[\s,;]+/, isLocalDate);
}

export function distinct(items: string[]): string[] {
  return items.filter((item, index) => items.indexOf(item) === index);
}

/** Moves one entry by one place. Out of range changes nothing. */
export function moveEntry<T>(items: readonly T[], index: number, by: 1 | -1): T[] {
  const target = index + by;
  const result = [...items];
  if (index >= 0 && index < result.length && target >= 0 && target < result.length) {
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

/** The categories that must be saved so that they stand in this order. The numbers in use are kept if they are all different. */
export function planOrder(categories: readonly ICategory[]): ICategory[] {
  const numbers = categories.map(category => category.sortOrder).sort((a, b) => a - b);
  const isUnique = numbers.every((number, index) => index === 0 || number > numbers[index - 1]);
  return categories
    .map((category, index) => ({ ...category, sortOrder: isUnique ? numbers[index] : (index + 1) * 10 }))
    .filter((category, index) => category.sortOrder !== categories[index].sortOrder);
}

/** A number field that is empty or wrong holds NaN, which no check accepts; the field itself needs `undefined` then. */
export function toField(value: number): number | undefined {
  return Number.isNaN(value) ? undefined : value;
}

/** Key of the texts for an event, such as `eventInProgress`: spaces and signs are left out. */
export function eventKey(event: NotificationEvent): string {
  return event.replace(/[^A-Za-z]/g, '');
}

export const TICKET_EVENTS: readonly NotificationEvent[] = [
  'UnAssigned', 'Assigned', 'Reply', 'Attachment', 'Internal Note', 'In Progress', 'Pending Info', 'Resolved', 'Closed', 'Merged',
  'Reopened', 'Escalated', 'SLA Warning', 'SLA Breached'
];
export const OTHER_EVENTS: readonly NotificationEvent[] = [
  'Draft Created', 'Submitted for Approval', 'Resubmitted', 'Approved / Published', 'Rejected / Returned', 'Withdrawn', 'AI answer reported'
];
