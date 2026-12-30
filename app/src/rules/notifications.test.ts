import {
  dueSlaAlerts, fillPlaceholders, placeholdersFor, planNotifications, unknownPlaceholders
} from './notifications';
import type { INotificationContext, INotificationRow, Occurrence } from './notifications';
import { NOTIFICATION_EVENTS } from './notificationTypes';
import { isStaffEvent, STANDARD_TEXTS } from './notificationTexts';
import { defaultSettings } from './settings';
import { ann, asAgent, asRequester, asSupervisor, ben, berlin, cho, rob, sam, ticket } from './testData';
import type { IActor } from './types';

const main = ticket({ id: 7, assignedAgent: ann, status: 'InProgress' });
const linked = ticket({ id: 8, requester: rob });
const article = { id: 40, title: 'Reset <a> password', author: ben };

function context(actor: IActor, change: (settings: INotificationContext['settings']) => void = () => undefined): INotificationContext {
  const settings = defaultSettings().notification_rules;
  change(settings);
  return { actor, settings };
}

/** "event>reader" */
function summary(rows: INotificationRow[]): string[] {
  return rows.map(row => `${row.event}>${'role' in row.recipient ? row.recipient.role : row.recipient.person.name}`);
}
const who = (occurrence: Occurrence, actor: IActor): string[] => summary(planNotifications(occurrence, context(actor)));

describe('who is told', () => {
  it('new ticket with and without an agent', () => {
    expect(who({ kind: 'created', ticket: main, availableAgents: [] }, asRequester)).toEqual(['Assigned>Ann Agent']);
    expect(who({ kind: 'created', ticket: ticket(), availableAgents: [ben, cho] }, asRequester)).toEqual([
      'UnAssigned>supervisor', 'UnAssigned>Ben Agent', 'UnAssigned>Cho Agent']);
  });

  it('a reply or file reaches the staff who did not write it', () => {
    (['reply', 'attachment'] as const).forEach(kind => {
      const event = kind === 'reply' ? 'Reply' : 'Attachment';
      expect(who({ kind, ticket: main }, asRequester)).toEqual([`${event}>Ann Agent`, `${event}>supervisor`]);
      expect(who({ kind, ticket: main }, asAgent)).toEqual([`${event}>supervisor`]);
      expect(who({ kind, ticket: main }, asSupervisor)).toEqual([`${event}>Ann Agent`]);
    });
  });

  it('NOT-1: an internal note stays between agent and supervisors', () => {
    expect(who({ kind: 'internalNote', ticket: main }, asAgent)).toEqual(['Internal Note>supervisor']);
    expect(who({ kind: 'internalNote', ticket: main }, asSupervisor)).toEqual(['Internal Note>Ann Agent']);
  });

  it('no row ever names a requester: their bell comes from their own tickets', () => {
    const all: Occurrence[] = [
      { kind: 'created', ticket: main, availableAgents: [] }, { kind: 'assigned', ticket: main }, { kind: 'reply', ticket: main },
      { kind: 'escalated', ticket: main }, { kind: 'reopened', ticket: main }, { kind: 'merged', primary: main, children: [linked] }
    ];
    all.forEach(occurrence => [asRequester, asAgent, asSupervisor].forEach(actor =>
      planNotifications(occurrence, context(actor)).forEach(({ recipient }) =>
        expect('role' in recipient ? recipient.role : recipient.person.name).toMatch(/^(supervisor|Ann Agent)$/))));
  });

  it('nobody is told about the own action', () => {
    expect(who({ kind: 'reopened', ticket: main }, asRequester)).toEqual(['Reopened>Ann Agent']);
    expect(who({ kind: 'assigned', ticket: main }, asAgent)).toEqual([]);
    expect(who({ kind: 'escalated', ticket: main }, asRequester)).toEqual(['Escalated>supervisor', 'Escalated>Ann Agent']);
  });

  it('a merge names the other tickets to staff', () => {
    expect(planNotifications({ kind: 'merged', primary: main, children: [linked] }, context(asSupervisor))[0].message).toContain('HD-8');
  });

  it('knowledge events', () => {
    expect(who({ kind: 'articleSubmitted', article }, asAgent)[0]).toBe('Submitted for Approval>supervisor');
    expect(who({ kind: 'articleApproved', article }, asSupervisor)[0]).toBe('Approved / Published>Ben Agent');
    expect(who({ kind: 'articleDraft', article }, { ...ben, role: 'agent' })[0]).toBe('Draft Created>Ben Agent');
    expect(who({ kind: 'articleResubmitted', article }, asAgent)[0]).toBe('Resubmitted>supervisor');
    expect(who({ kind: 'articleWithdrawn', article }, asSupervisor)[0]).toBe('Withdrawn>Ben Agent');
    const rejected = planNotifications({ kind: 'articleRejected', article, reason: 'Add a picture' }, context(asSupervisor));
    expect(rejected[0].message).toBe('Your article "Reset <a> password" was returned for revision by Sam Supervisor.\nAdd a picture');
    expect(who({ kind: 'answerReported' }, asRequester)).toEqual(['AI answer reported>supervisor']);
  });
});

describe('switches and texts', () => {
  const assigned: Occurrence = { kind: 'assigned', ticket: main };

  it('respects the switch of the event', () => {
    expect(summary(planNotifications(assigned, context(asSupervisor, settings => { settings.rules.Assigned.active = false; })))).toEqual([]);
  });

  it('uses the text of the supervisor', () => {
    const own = (settings: INotificationContext['settings']): void => {
      settings.rules.Assigned.message = 'Hi [display name], [Ticket ID] is <new> [Unknown]';
    };
    expect(planNotifications(assigned, context(asSupervisor, own))[0].message).toBe('Hi Ann Agent, HD-7 is <new> [Unknown]');
  });

  it('does not read inserted values as placeholders', () => {
    expect(fillPlaceholders('[KB Article Title] by [Author Name]', { 'KB Article Title': '[Author Name]', 'Author Name': 'Ben' }))
      .toBe('[Author Name] by Ben');
    expect(unknownPlaceholders('[Ticket ID] [ticket id] [Foo]')).toEqual(['[Foo]']);
  });

  it('has a standard text with known placeholders for every event of staff', () => {
    NOTIFICATION_EVENTS.filter(isStaffEvent).forEach(event => {
      const text = STANDARD_TEXTS[event];
      expect([event, text.length > 0, unknownPlaceholders(text)]).toEqual([event, true, []]);
      placeholdersFor(event).forEach(name => expect(unknownPlaceholders(`[${name}]`)).toEqual([]));
    });
  });
});

describe('due-date alerts (SLA-14)', () => {
  const now = new Date('2027-01-06T10:00:00Z');
  const late = ticket({ id: 1, dueAt: '2027-01-06T09:00:00Z' });
  const soon = ticket({ id: 2, dueAt: '2027-01-06T11:00:00Z' });
  const paused = ticket({ id: 3, dueAt: '2027-01-05T11:00:00Z', status: 'Pending' });

  it('sends each alert once', () => {
    expect(dueSlaAlerts([late, soon, paused, late], [], berlin, now)).toEqual([
      { ticketId: 1, event: 'SLA Breached' }, { ticketId: 2, event: 'SLA Warning' }]);
    expect(dueSlaAlerts([late, soon], [{ ticketId: 1, event: 'SLA Warning' }, { ticketId: 2, event: 'SLA Warning' }], berlin, now))
      .toEqual([{ ticketId: 1, event: 'SLA Breached' }]);
  });

  it('goes to the agent and the supervisors, not to the requester', () => {
    expect(who({ kind: 'sla', ticket: main, event: 'SLA Breached' }, { ...sam, role: 'supervisor' })).toEqual([
      'SLA Breached>Ann Agent', 'SLA Breached>supervisor']);
  });

  it('also reaches the agent whose own browser found it', () => {
    expect(who({ kind: 'sla', ticket: main, event: 'SLA Warning' }, asAgent)).toContain('SLA Warning>Ann Agent');
    expect(who({ kind: 'assigned', ticket: main, isAutomatic: true }, asAgent)).toContain('Assigned>Ann Agent');
  });
});
