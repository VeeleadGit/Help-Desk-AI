import { allowedActions } from './actions';
import { planEscalation } from './escalation';
import { followUpStage, planCloseWithoutAnswer } from './pendingFollowUp';
import { planReopen, reopenDeadline, suggestsReopening } from './reopen';
import { defaultSettings } from './settings';
import { planCloseWithFeedback, planFeedback, satisfactionSummary } from './satisfaction';
import { planRestoreFromSpam } from './spam';
import { NOW, ann, asAgent, asRequester, asSupervisor, ben, berlin, rob, settings, ticket } from './testData';
import type { PlanResult, TicketPriority } from './types';

const at = NOW.toISOString();
const outcome = (result: PlanResult): unknown => (result.allowed ? result.change : result.reason);
const hoursAgo = (hours: number, milliseconds: number = 0): string =>
  new Date(NOW.getTime() - hours * 3600000 - milliseconds).toISOString();

const twoDays = { requesterDays: 2 };

describe('reopen (REQ-9)', () => {
  it('lasts five days by the standard settings', () => {
    expect(reopenDeadline({ resolvedAt: '2026-12-14T10:00:00.000Z' }, defaultSettings().reopening)?.toISOString()).toBe('2026-12-19T10:00:00.000Z');
    expect(reopenDeadline({}, defaultSettings().reopening)).toBeUndefined();
  });

  const resolved = ticket({ status: 'Resolved', assignedAgent: ann, dueAt: undefined, reopenCount: 1 });

  it('is possible for the requester up to and including the set days', () => {
    const at48 = (extra: number): unknown =>
      outcome(planReopen({ ...resolved, resolvedAt: hoursAgo(48, extra) }, asRequester, berlin, NOW, twoDays));
    expect(at48(-1000)).toEqual({ status: 'New', reopenCount: 2, resolvedAt: null });
    expect(at48(0)).toEqual({ status: 'New', reopenCount: 2, resolvedAt: null });
    expect(at48(1000)).toBe('reopenWindowExpired');
  });

  it('is refused without a date, for closed tickets and for somebody else', () => {
    expect(outcome(planReopen(resolved, asRequester, berlin, NOW, twoDays))).toBe('reopenWindowExpired');
    expect(outcome(planReopen({ ...resolved, status: 'Closed' }, asRequester, berlin, NOW, twoDays))).toBe('notResolved');
    expect(outcome(planReopen({ ...resolved, requester: rob }, asRequester, berlin, NOW, twoDays))).toBe('notOwnTicket');
  });

  it('has no time limit for staff, who do not reopen linked tickets', () => {
    const old = { ...resolved, resolvedAt: hoursAgo(500) };
    expect(outcome(planReopen(old, asAgent, berlin, NOW, twoDays))).toMatchObject({ status: 'New' });
    expect(outcome(planReopen({ ...old, mergedIntoId: 1 }, asAgent, berlin, NOW, twoDays))).toBe('linkedTicket');
  });

  it('moves the due date by the working time spent in Resolved and writes one audit row', () => {
    // Resolved Tuesday 17:00, reopened Wednesday 11:00 in Berlin: 1 + 2 working hours.
    const plan = planReopen({ ...resolved, resolvedAt: '2027-01-05T16:00:00Z', dueAt: '2027-01-05T17:00:00.000Z' },
      asRequester, berlin, NOW, twoDays, 'Still broken');
    expect(plan).toMatchObject({
      change: { dueAt: '2027-01-06T11:00:00.000Z' },
      audit: [{ action: 'Reopened', details: 'Status changed from Resolved to New. Still broken' }]
    });
  });

  it.each([
    'Please re-open the ticket', 'The issue still persists', 'It doesn\u2019t work', '<p>still <b>not working</b></p>',
    'Problem not resolved.', 'I am still facing the same issue', 'The issue remains unresolved', 'It is still broken'
  ])('REQ-10: "%s" suggests reopening', text => expect(suggestsReopening(text)).toBe(true));

  it.each(['Thank you, it works now', 'All good, please close', '', 'I opened the window'])('"%s" does not', text =>
    expect(suggestsReopening(text)).toBe(false));
});

describe('escalation (REQ-11)', () => {
  const escalate = (changes: Parameters<typeof ticket>[0], actor = asRequester): unknown =>
    outcome(planEscalation(ticket(changes), actor, settings.escalation, berlin, NOW));

  it('sets a new due date counted in working days', () => {
    expect(escalate({})).toEqual({ status: 'Escalated', isEscalated: true, dueAt: '2027-01-07T10:00:00.000Z' });
  });

  it('is open to requesters for the switched-on priorities only', () => {
    const allowed = (['Critical', 'High', 'Medium', 'Low'] as TicketPriority[])
      .filter(priority => typeof escalate({ priority }) === 'object');
    expect(allowed).toEqual(['Critical', 'High']);
    expect(escalate({ priority: 'Low' })).toBe('escalationNotAllowed');
  });

  it('depends on the status', () => {
    expect(escalate({ status: 'Escalated' })).toBe('alreadyEscalated');
    (['Resolved', 'Closed', 'Merged', 'Spam'] as const).forEach(status => expect(escalate({ status })).toBe('transition'));
    expect(escalate({ requester: rob })).toBe('notOwnTicket');
  });

  it('lets staff escalate again only after the new due date', () => {
    const escalated = { status: 'Escalated' as const, isEscalated: true };
    expect(escalate({ ...escalated, dueAt: '2027-01-07T10:00:00Z' }, asSupervisor as typeof asRequester)).toBe('alreadyEscalated');
    expect(escalate({ ...escalated, dueAt: '2027-01-06T09:00:00Z' }, asSupervisor as typeof asRequester)).toMatchObject({ isEscalated: true });
  });

  it('gives a linked ticket no due date; the main ticket is escalated by staff', () => {
    expect(escalate({ mergedIntoId: 1, dueAt: undefined })).toEqual({ status: 'Escalated', isEscalated: true });
    expect(escalate({ mergedIntoId: 1 }, asAgent as typeof asRequester)).toBe('linkedTicket');
  });
});

describe('satisfaction (REQ-8)', () => {
  const resolved = ticket({ status: 'Resolved' });
  const close = (feedback: Parameters<typeof planCloseWithFeedback>[2]): unknown =>
    outcome(planCloseWithFeedback(resolved, asRequester, feedback, berlin, NOW));

  it('closes with or without feedback and never stores 0 for "no score"', () => {
    expect(close({ score: 5, comment: ' Quick ' }))
      .toEqual({ status: 'Closed', closedAt: at, satisfactionScore: 5, satisfactionComment: 'Quick' });
    expect(close({})).toEqual({ status: 'Closed', closedAt: at });
    [0, 6, 2.5, NaN].forEach(score => expect(close({ score })).toBe('scoreInvalid'));
  });

  it('belongs to the requester alone', () => {
    expect(outcome(planCloseWithFeedback(resolved, asSupervisor, {}, berlin, NOW))).toBe('notOwnTicket');
    expect(outcome(planCloseWithFeedback(ticket(), asRequester, {}, berlin, NOW))).toBe('notResolved');
    expect(outcome(planFeedback(ticket({ status: 'Closed' }), asRequester, { score: 3 }))).toEqual({ satisfactionScore: 3 });
    expect(outcome(planFeedback(ticket({ status: 'Closed' }), asRequester, {}))).toBe('nothingChanged');
  });

  it('is summarised without counting missing scores', () => {
    expect(satisfactionSummary([{ satisfactionScore: 5 }, { satisfactionScore: 4 }, {}, { satisfactionScore: 4 }]))
      .toEqual({ answers: 3, average: 4.3, distribution: [0, 0, 0, 2, 1] });
    expect(satisfactionSummary([{}]).average).toBeUndefined();
  });
});

describe('spam', () => {
  it('is restored by staff', () => {
    expect(outcome(planRestoreFromSpam(ticket({ status: 'Spam' }), asAgent, berlin, NOW))).toEqual({ status: 'New' });
    expect(outcome(planRestoreFromSpam(ticket(), asAgent, berlin, NOW))).toBe('transition');
  });
});

describe('waiting tickets (TKT-16)', () => {
  const pending = settings.pending_user;
  const waiting = (hours: number): ReturnType<typeof ticket> => ticket({ status: 'Pending', pendingSince: hoursAgo(hours), dueAt: undefined });

  it('has two reminders and then "close"', () => {
    expect([23, 24, 72, 120].map(hours => followUpStage(waiting(hours), pending, NOW)))
      .toEqual(['none', 'reminder1', 'reminder2', 'close']);
    expect(followUpStage(waiting(500), { ...pending, enabled: false }, NOW)).toBe('none');
    expect(followUpStage({ status: 'Pending' }, pending, NOW)).toBe('none');
  });

  it('closes through Resolved with both dates and two audit rows; supervisors only', () => {
    const plan = planCloseWithoutAnswer(waiting(120), asSupervisor, pending, berlin, NOW, '<p>No answer</p>');
    expect(plan).toMatchObject({
      change: { status: 'Closed', resolvedAt: at, closedAt: at, pendingSince: null, resolutionHtml: '<p>No answer</p>' },
      audit: [{ action: 'Resolved', oldValue: 'Pending' }, { action: 'StatusChanged', oldValue: 'Resolved', newValue: 'Closed' }]
    });
    expect(outcome(planCloseWithoutAnswer(waiting(120), asAgent, pending, berlin, NOW, ''))).toBe('role');
    expect(outcome(planCloseWithoutAnswer(waiting(119), asSupervisor, pending, berlin, NOW, ''))).toBe('tooEarly');
    expect(outcome(planCloseWithoutAnswer(ticket(), asSupervisor, pending, berlin, NOW, ''))).toBe('notPending');
  });
});

describe('allowed actions', () => {
  const actionSettings = { escalation: settings.escalation, merge: settings.merge_settings, reopening: twoDays };
  const names = (changes: Parameters<typeof ticket>[0], actor: Parameters<typeof allowedActions>[1]): string[] => {
    const actions = allowedActions(ticket(changes), actor, actionSettings, NOW) as unknown as { [name: string]: unknown };
    return Object.keys(actions).filter(name => actions[name] === true).sort();
  };

  it('for the requester', () => {
    expect(names({}, asRequester)).toEqual(['canEscalate', 'canReply']);
    expect(names({ status: 'Resolved', resolvedAt: hoursAgo(1) }, asRequester)).toEqual(['canClose', 'canRate', 'canReopen', 'canReply']);
    expect(names({ status: 'Closed' }, asRequester)).toEqual(['canRate']);
    expect(names({ status: 'Resolved', requester: rob }, asRequester)).toEqual([]);
  });

  it('for the agent', () => {
    expect(names({}, asAgent)).toEqual(['canAddNote', 'canEditClassification', 'canEscalate', 'canMerge', 'canReply', 'canResolve', 'canTakeOver']);
    expect(names({ assignedAgent: ann }, asAgent)).toContain('canAssign');
    expect(names({ assignedAgent: ben }, asAgent)).not.toContain('canUnassign');
    expect(names({ status: 'Resolved', resolvedAt: at }, asAgent)).toEqual(['canAddNote', 'canCreateKnowledgeDraft', 'canReopen', 'canReply']);
  });

  it('for the supervisor, and hardly any on a linked ticket', () => {
    expect(names({ status: 'Resolved', resolvedAt: at }, asSupervisor)).toContain('canClose');
    expect(names({ mergedIntoId: 1 }, asSupervisor)).toEqual([]);
  });
});
