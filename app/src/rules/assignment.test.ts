import {
  checkAssignment, chooseAgent, repeatedAgents, needsAutomaticAssignment, planAssignment,
  planAutomaticAssignment, planUnassignment, replyTakesOver
} from './assignment';
import type { IAssignmentRequest, IRosterEntry, IRotationEntry } from './assignment';
import { NOW, ann, asAgent, asRequester, asSupervisor, ben, berlin, cho, rita, sam, settings, ticket } from './testData';
import type { IRulePerson } from './types';

const row = (rowId: number, agent: IRulePerson, stage?: number, extra: Partial<IRotationEntry> = {}): IRotationEntry =>
  ({ rowId, agent, stage, ...extra });
const present = (person: IRulePerson, availability: string = 'Available', isActive: boolean = true): IRosterEntry =>
  ({ person, availability, isActive });
const everyone = [present(ann), present(ben), present(cho)];

function choose(changes: Partial<IAssignmentRequest>): ReturnType<typeof chooseAgent> {
  return chooseAgent({
    ticketId: 6, rotation: [row(1, ann, 1), row(2, ben, 2), row(3, cho, 3)], roster: everyone,
    settings: settings.auto_assignment, ...changes
  });
}
const nameOf = (changes: Partial<IAssignmentRequest>): string | undefined => {
  const { agent } = choose(changes);
  return agent && agent.name;
};

describe('rotation', () => {
  it('ASG-1: the ticket number chooses, in the order of the stages', () => {
    expect([6, 7, 8, 9].map(ticketId => nameOf({ ticketId }))).toEqual([ann.name, ben.name, cho.name, ann.name]);
  });

  it('ASG-2: leaves out people who are busy, unavailable or inactive', () => {
    [present(ben, 'Busy'), present(ben, 'Unavailable'), present(ben, 'Available', false)].forEach(entry =>
      expect([6, 7, 8].map(ticketId => nameOf({ ticketId, roster: [present(ann), entry, present(cho)] })))
        .toEqual([ann.name, cho.name, ann.name]));
  });

  it('ASG-2: counts a missing row or empty availability as available, and everybody once', () => {
    expect(nameOf({ ticketId: 7, roster: [present(ann), present(cho)] })).toBe(ben.name);
    expect(nameOf({ ticketId: 7, roster: [present(ann), present(ben, ''), present(cho)] })).toBe(ben.name);
    const rotation = [row(1, ann, 1), row(2, ben, 2), row(4, ben, 5)];
    expect([0, 1, 2].map(ticketId => nameOf({ ticketId, rotation }))).toEqual([ann.name, ben.name, ann.name]);
  });

  it('ASG-3: prefers rows for the sub-category; other tickets use the general rows', () => {
    const rotation = [row(1, ann, 1), row(2, ben, 1, { subCategoryIds: [70] }), row(3, cho, 0, { isActive: false })];
    expect(nameOf({ rotation, subCategoryId: 70 })).toBe(ben.name);
    expect(nameOf({ rotation, subCategoryId: 71 })).toBe(ann.name);
    expect(nameOf({ rotation })).toBe(ann.name);
  });

  it('ASG-4: equal stages follow the row ID; a missing stage comes last', () => {
    const rotation = [row(9, ann), row(5, cho, 0), row(8, ben, 1), row(2, rita, 1)];
    expect([0, 1, 2, 3].map(ticketId => nameOf({ ticketId, rotation, roster: [] })))
      .toEqual([rita.name, ben.name, cho.name, ann.name]);
  });

  it('ASG-5: fallbacks', () => {
    const auto = settings.auto_assignment;
    const nobody = { rotation: [] };
    expect(choose(nobody)).toEqual({ source: 'none', problem: 'noAgentsMapped' });
    expect(choose({ ...nobody, ticketId: 7, settings: { ...auto, fallback: 'Round-Robin' } }))
      .toEqual({ agent: ben, source: 'roundRobin', problem: 'noAgentsMapped' });
    expect(choose({ roster: [ann, ben, cho].map(person => present(person, 'Busy')), settings: { ...auto, fallback: 'Round-Robin' } }))
      .toEqual({ source: 'none', problem: 'nobodyAvailable' });
    expect(choose({ ...nobody, settings: { ...auto, fallback: 'Supervisor', fallbackSupervisors: [sam] } }).agent).toBe(sam);
    expect(choose({ ...nobody, settings: { ...auto, fallback: 'Supervisor' } }).source).toBe('none');
    expect(choose({ settings: { ...auto, enabled: false } })).toEqual({ source: 'none', problem: 'off' });
  });

  it('ASG-6: only tickets that were never assigned are completed', () => {
    expect(needsAutomaticAssignment(ticket(), ['Created'])).toBe(true);
    expect(needsAutomaticAssignment(ticket(), ['Created', 'Assigned', 'Unassigned'])).toBe(false);
    expect(needsAutomaticAssignment(ticket({ assignedAgent: ann }), ['Created'])).toBe(false);
    expect(needsAutomaticAssignment(ticket({ mergedIntoId: 2 }), ['Created'])).toBe(false);
  });
});

describe('who may assign', () => {
  const free = ticket();
  const reason = (check: ReturnType<typeof checkAssignment>): unknown => (check.allowed ? 'yes' : check.reason);

  it('follows the role', () => {
    expect(reason(checkAssignment(free, ann, asRequester))).toBe('role');
    expect(reason(checkAssignment(free, ben, asSupervisor))).toBe('yes');
    expect(reason(checkAssignment(free, ann, asAgent))).toBe('yes');
    expect(reason(checkAssignment(free, ben, asAgent))).toBe('role');
    expect(reason(checkAssignment(ticket({ assignedAgent: ann }), ben, asAgent))).toBe('yes');
    expect(reason(checkAssignment(ticket({ assignedAgent: ben }), ann, asAgent))).toBe('role');
    expect(reason(checkAssignment(ticket({ assignedAgent: ben }), ben, asSupervisor))).toBe('sameAgent');
    expect(reason(checkAssignment(ticket({ status: 'Closed' }), ben, asSupervisor))).toBe('transition');
    expect(reason(checkAssignment(ticket({ mergedIntoId: 1 }), ben, asSupervisor))).toBe('linkedTicket');
  });

  it('TKT-7: asks for category and sub-category before an agent takes a ticket', () => {
    expect(reason(checkAssignment(ticket({ categoryName: '' }), ann, asAgent))).toBe('categoryRequired');
    expect(reason(checkAssignment(ticket({ subCategoryName: '' }), ann, asAgent))).toBe('subCategoryRequired');
  });

  it('writes agent, status and one audit row', () => {
    const plan = planAssignment(ticket({ assignedAgent: ann, status: 'InProgress' }), ben, asSupervisor, berlin, NOW);
    expect(plan).toMatchObject({
      change: { status: 'Assigned', assignedAgent: ben, assignedAt: NOW.toISOString() },
      audit: [{ action: 'Assigned', oldValue: ann.name, newValue: ben.name }]
    });
  });

  it('QA-5: another agent changes neither an escalation nor the wait for the requester', () => {
    const waiting = ticket({ assignedAgent: ann, status: 'Pending', pendingSince: '2027-01-05T09:00:00.000Z' });
    const escalated = ticket({ assignedAgent: ann, status: 'Escalated', isEscalated: true });
    // Neither status, start of the pause nor due date is part of the change.
    const change = { assignedAgent: ben, assignedAt: NOW.toISOString() };
    [planAssignment(waiting, ben, asSupervisor, berlin, NOW), planAssignment(escalated, ben, asAgent, berlin, NOW)]
      .forEach(plan => expect(plan).toEqual({ allowed: true, change, audit: [expect.objectContaining({ action: 'Assigned', newValue: ben.name })] }));
    // Somebody takes an escalated ticket that had no agent: it stays in the list of escalated tickets.
    expect(planAssignment({ ...escalated, assignedAgent: undefined }, ann, asAgent, berlin, NOW))
      .toMatchObject({ change: { assignedAgent: ann, assignedAt: NOW.toISOString() } });
  });

  it('unassigns to New', () => {
    const own = ticket({ assignedAgent: ann, status: 'InProgress' });
    expect(planUnassignment(own, asAgent, berlin, NOW)).toMatchObject({
      change: { status: 'New', assignedAgent: null, assignedAt: null }, audit: [{ action: 'Unassigned' }]
    });
    expect(planUnassignment({ ...own, assignedAgent: ben }, asAgent, berlin, NOW)).toEqual({ allowed: false, reason: 'role' });
    expect(planUnassignment(free, asSupervisor, berlin, NOW)).toEqual({ allowed: false, reason: 'nothingChanged' });
  });

  it('records automatic assignments', () => {
    expect(planAutomaticAssignment(free, { agent: ben, source: 'category' }, berlin, NOW)).toMatchObject({
      change: { assignedAgent: ben, status: 'Assigned' }, audit: [{ action: 'Assigned', newValue: ben.name }]
    });
    expect(planAutomaticAssignment(free, { source: 'none' }, berlin, NOW).allowed).toBe(false);
  });

  it('knows when a reply takes the ticket over', () => {
    expect(replyTakesOver(free, asAgent)).toBe(true);
    expect(replyTakesOver(free, asSupervisor)).toBe(false);
    expect(replyTakesOver(ticket({ assignedAgent: ben }), asAgent)).toBe(false);
  });
});

describe('repeated agents of a category', () => {
  const entry = (agent: typeof ann, ...subCategoryIds: number[]): { agent: typeof ann; subCategoryIds: number[] } => ({ agent, subCategoryIds });

  it('finds the second entry for the same sub-category or for the whole category', () => {
    expect(repeatedAgents([entry(ann), entry(ben), entry(ann)])).toEqual([2]);
    expect(repeatedAgents([entry(ann, 1, 2), entry(ann, 2, 3)])).toEqual([1]);
  });

  it('allows one agent for a sub-category and for the rest', () => {
    expect(repeatedAgents([entry(ann), entry(ann, 1), entry(ann, 2), entry(ben, 1)])).toEqual([]);
  });
});
