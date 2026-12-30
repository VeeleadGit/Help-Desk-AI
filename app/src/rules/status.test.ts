import { TRANSITIONS, checkStatusChange, planClassification, planStatusChange, statusChoices } from './status';
import { inDays, NOW, ann, asAgent, asRequester, asSupervisor, berlin, rob, ticket } from './testData';
import type { ITicketPlan, PlanResult, TicketStatus } from './types';

const ALL: TicketStatus[] = ['New', 'Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Closed', 'Merged', 'Spam'];

/** Copied by hand from the data model, section 6: From -> To. */
const TABLE: Record<TicketStatus, TicketStatus[]> = {
  New: ['Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Spam'],
  Assigned: ['New', 'InProgress', 'Pending', 'Escalated', 'Resolved', 'Spam'],
  InProgress: ['New', 'Assigned', 'Pending', 'Escalated', 'Resolved', 'Spam'],
  Pending: ['New', 'Assigned', 'InProgress', 'Escalated', 'Resolved', 'Spam'],
  Escalated: ['New', 'Assigned', 'InProgress', 'Pending', 'Resolved', 'Spam'],
  Resolved: ['New', 'Closed', 'Merged'],
  Closed: [],
  Merged: [],
  Spam: ['New']
};

function plan(result: PlanResult): ITicketPlan {
  if (!result.allowed) {
    throw new Error(result.reason);
  }
  return result;
}

describe('status table (TKT-1)', () => {
  it.each(ALL)('from %s', from => {
    ALL.forEach(to => expect([to, TRANSITIONS[from].indexOf(to) >= 0]).toEqual([to, TABLE[from].indexOf(to) >= 0]));
  });

  it('offers these choices to an agent', () => {
    const choices = (status: TicketStatus): string => statusChoices(ticket({ status, assignedAgent: ann }), asAgent).join();
    expect(choices('New')).toBe('Assigned,InProgress,Pending,Resolved,Spam');
    expect(choices('Pending')).toBe('Assigned,InProgress,Resolved,Spam');
    expect(choices('Resolved')).toBe('');
    expect(choices('Closed')).toBe('');
    expect(choices('Spam')).toBe('New');
  });

  it('lets supervisors close resolved tickets', () => {
    expect(statusChoices(ticket({ status: 'Resolved' }), asSupervisor)).toEqual(['Closed']);
  });

  it('lets requesters only close their own resolved ticket', () => {
    ALL.forEach(status => expect([status, statusChoices(ticket({ status }), asRequester)])
      .toEqual([status, status === 'Resolved' ? ['Closed'] : []]));
    expect(checkStatusChange(ticket({ status: 'Resolved', requester: rob }), 'Closed', asRequester))
      .toEqual({ allowed: false, reason: 'notOwnTicket' });
  });

  it('names the action to use instead', () => {
    const reason = (from: TicketStatus, to: TicketStatus): unknown =>
      (checkStatusChange(ticket({ status: from }), to, asSupervisor) as { reason?: string }).reason;
    expect(reason('InProgress', 'New')).toBe('useUnassign');
    expect(reason('Resolved', 'New')).toBe('useReopen');
    expect(reason('Resolved', 'Merged')).toBe('useMerge');
    expect(reason('New', 'Escalated')).toBe('useEscalate');
    expect(reason('New', 'Assigned')).toBe('agentRequired');
    expect(reason('New', 'New')).toBe('nothingChanged');
    expect(reason('Closed', 'New')).toBe('transition');
  });

  it('protects linked tickets', () => {
    expect(statusChoices(ticket({ status: 'InProgress', mergedIntoId: 3 }), asSupervisor)).toEqual([]);
    expect(statusChoices(ticket({ status: 'Resolved', mergedIntoId: 3 }), asSupervisor)).toEqual([]);
    expect(checkStatusChange(ticket({ mergedCount: 1 }), 'Spam', asAgent)).toEqual({ allowed: false, reason: 'hasLinkedTickets' });
  });
});

describe('planStatusChange (TKT-2)', () => {
  const at = NOW.toISOString();

  it('sets the date that belongs to the status and nothing else', () => {
    const t = ticket({ assignedAgent: ann });
    const change = (to: TicketStatus): unknown => plan(planStatusChange(t, to, asAgent, berlin, NOW, '<p>Done</p>')).change;
    expect(change('Assigned')).toEqual({ status: 'Assigned', assignedAt: at });
    expect(change('InProgress')).toEqual({ status: 'InProgress', inProgressAt: at });
    expect(change('Pending')).toEqual({ status: 'Pending', pendingSince: at });
    expect(change('Resolved')).toEqual({ status: 'Resolved', resolvedAt: at, resolutionHtml: '<p>Done</p>' });
    expect(change('Spam')).toEqual({ status: 'Spam' });
  });

  it('needs a resolution text that is more than empty markup', () => {
    const t = ticket({ status: 'InProgress' });
    expect(planStatusChange(t, 'Resolved', asAgent, berlin, NOW, '<p>&nbsp;<br></p>'))
      .toEqual({ allowed: false, reason: 'resolutionRequired' });
  });

  it('ends a pause and moves the due date', () => {
    const t = ticket({ status: 'Pending', pendingSince: '2027-01-06T08:00:00Z', dueAt: '2027-01-07T09:00:00.000Z' });
    expect(plan(planStatusChange(t, 'InProgress', asAgent, berlin, NOW)).change)
      .toEqual({ status: 'InProgress', inProgressAt: at, pendingSince: null, dueAt: '2027-01-07T11:00:00.000Z' });
  });

  it('turns a linked ticket into Merged when its requester closes it', () => {
    const result = plan(planStatusChange(ticket({ status: 'Resolved', mergedIntoId: 3 }), 'Closed', asRequester, berlin, NOW));
    expect(result.change).toEqual({ status: 'Merged', closedAt: at });
    expect(result.audit[0]).toMatchObject({ action: 'Merged', oldValue: 'Resolved', newValue: 'Merged' });
  });

  it('writes one audit row with the most specific action', () => {
    const { audit } = plan(planStatusChange(ticket({ status: 'InProgress' }), 'Resolved', asAgent, berlin, NOW, '<b>New toner</b>'));
    expect(audit).toEqual([{
      action: 'Resolved', title: 'Status Changed: HD-5', oldValue: 'InProgress', newValue: 'Resolved', ticketId: 5,
      details: 'Status changed from InProgress to Resolved. New toner'
    }]);
  });
});

describe('planClassification (TKT-8)', () => {
  const days = inDays({ Critical: 1, High: 2, Medium: 3, Low: 5 });
  const t = { ...ticket({ status: 'InProgress', assignedAgent: ann, firstReplyAt: '2027-01-04T10:00:00.000Z' }), type: 'Incident' };

  it('counts the new due date from creation, except for escalated tickets', () => {
    expect(plan(planClassification(t, { priority: 'Critical' }, asAgent, days, berlin, NOW)).change)
      .toEqual({ priority: 'Critical', dueAt: '2027-01-05T09:00:00.000Z' });
    expect(plan(planClassification({ ...t, isEscalated: true }, { priority: 'Critical' }, asAgent, days, berlin, NOW)).change)
      .toEqual({ priority: 'Critical' });
  });

  it('puts the ticket back into the queue when an agent changes the category, but not for a supervisor', () => {
    const input = { categoryName: 'Software', subCategoryName: 'Office' };
    const byAgent = plan(planClassification(t, input, asAgent, days, berlin, NOW));
    expect(byAgent.change).toEqual({ status: 'New', assignedAgent: null, assignedAt: null });
    expect(byAgent.audit.map(row => row.action)).toEqual(['FieldChanged', 'FieldChanged', 'Unassigned']);
    expect(plan(planClassification(t, input, asSupervisor, days, berlin, NOW)).change).toEqual({});
  });

  it('refuses requesters, finished tickets and empty changes', () => {
    const reason = (result: PlanResult): unknown => (result as { reason?: string }).reason;
    expect(reason(planClassification(t, { priority: 'Low' }, asRequester, days, berlin, NOW))).toBe('role');
    expect(reason(planClassification({ ...t, status: 'Closed' }, { priority: 'Low' }, asAgent, days, berlin, NOW))).toBe('transition');
    expect(reason(planClassification(t, { priority: 'High', type: 'Incident' }, asAgent, days, berlin, NOW))).toBe('nothingChanged');
  });
});
