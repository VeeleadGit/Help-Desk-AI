import type { TicketPriority } from './types';
import type { IPriorityTargets, SlaTargets } from './settings';
/** Builders for the tests of this folder. */
import { WorkingCalendar } from './calendar';
import { defaultSettings } from './settings';
import type { IActor, IRulePerson, IRuleTicket } from './types';

export const NOW = new Date('2027-01-06T10:00:00Z');
export const berlin = new WorkingCalendar(defaultSettings().sla_config, 'Europe/Berlin');
export const settings = defaultSettings();

export const rita: IRulePerson = { id: 1, name: 'Rita Request', email: 'rita@contoso.com' };
export const rob: IRulePerson = { id: 2, name: 'Rob Other', email: 'rob@contoso.com' };
export const ann: IRulePerson = { id: 11, name: 'Ann Agent', email: 'ann@contoso.com' };
export const ben: IRulePerson = { id: 12, name: 'Ben Agent', email: 'ben@contoso.com' };
export const cho: IRulePerson = { id: 13, name: 'Cho Agent', email: 'cho@contoso.com' };
export const sam: IRulePerson = { id: 21, name: 'Sam Supervisor', email: 'sam@contoso.com' };

export const asRequester: IActor = { ...rita, role: 'requester' };
export const asAgent: IActor = { ...ann, role: 'agent' };
export const asSupervisor: IActor = { ...sam, role: 'supervisor' };

export function ticket(changes: Partial<IRuleTicket> = {}): IRuleTicket {
  const id = changes.id || 5;
  return {
    id,
    number: `HD-${id}`,
    title: 'Printer does not print',
    priority: 'High',
    status: 'New',
    requester: rita,
    categoryName: 'Hardware',
    subCategoryName: 'Printer',
    createdAt: '2027-01-04T09:00:00.000Z',
    modifiedAt: '2027-01-04T09:00:00.000Z',
    dueAt: '2027-01-06T09:00:00.000Z',
    isEscalated: false,
    reopenCount: 0,
    mergedCount: 0,
    ...changes
  };
}

/** Targets counted in working days only, so that expected dates are easy to read. */
export function inDays(days: Record<TicketPriority, number>): SlaTargets {
  const of = (value: number): IPriorityTargets => ({ firstReply: { value: 1, unit: 'hours' }, solve: { value, unit: 'days' }, isAroundTheClock: false });
  return { Critical: of(days.Critical), High: of(days.High), Medium: of(days.Medium), Low: of(days.Low) };
}
