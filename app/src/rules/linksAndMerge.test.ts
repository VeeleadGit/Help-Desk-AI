import {
  confirmsRaisedTicket, expectedMainId, linkedTicketAction, mirrorFields, replyTargets
} from './links';
import type { ITicketLink } from './links';
import { checkMerge, checkMergeable, copiedFileName, copiedFromMark, planMerge } from './merge';
import type { IMergePlan, IMergeRequest } from './merge';
import { NOW, ann, asAgent, asRequester, rita, rob, settings, ticket } from './testData';
import type { TicketStatus } from './types';

const link = (changes: Partial<ITicketLink> = {}): ITicketLink => ({
  primaryTicketId: 1, linkedTicketId: 2, kind: 'merge', linkedAt: '2027-01-05T10:00:00Z', mirroredStatus: 'InProgress',
  isOpen: true, ...changes
});
const primary = { ...ticket({ id: 1, status: 'InProgress', assignedAgent: ann }), resolutionHtml: '' };
const REASON = 'Same broken printer on floor 3';

function request(changes: Partial<IMergeRequest> = {}): IMergeRequest {
  return { primary, others: [ticket({ id: 2, requester: rob }), ticket({ id: 3 })], links: [], reason: REASON, ...changes };
}

describe('merge (TKT-9)', () => {
  it('links the others and turns them into mirrors of the main ticket', () => {
    const plan = planMerge(request(), asAgent, settings.merge_settings, NOW) as IMergePlan;
    expect(plan.allowed).toBe(true);
    expect(plan.newLinks).toEqual([2, 3].map(linkedTicketId => ({
      primaryTicketId: 1, linkedTicketId, kind: 'merge', linkedAt: NOW.toISOString(), mirroredStatus: 'InProgress', isOpen: true
    })));
    expect(plan.children[0]).toEqual({
      ticketId: 2,
      change: {
        status: 'InProgress', assignedAgent: ann, resolvedAt: null, resolutionHtml: '', mergedIntoId: 1, mergedCount: 0,
        dueAt: null, pendingSince: null
      }
    });
    expect(plan.primaryChange).toEqual({ mergedCount: 2 });
    expect(plan.audit.map(row => [row.ticketId, row.action])).toEqual([[2, 'Merged'], [3, 'Merged'], [1, 'Merged']]);
    expect(plan.audit[2].details).toBe(`Merged in: HD-2, HD-3. Reason: ${REASON}`);
  });

  it('moves tickets that were linked to a merged ticket and counts them', () => {
    const links = [link({ primaryTicketId: 3, linkedTicketId: 8 }), link({ linkedTicketId: 9 }), link({ linkedTicketId: 10, isOpen: false })];
    const plan = planMerge(request({ links }), asAgent, settings.merge_settings, NOW) as IMergePlan;
    expect(plan.movedTicketIds).toEqual([8]);
    expect(plan.primaryChange.mergedCount).toBe(4);
  });

  it('keeps the group within its limit, including the main ticket', () => {
    const others = (count: number): ReturnType<typeof ticket>[] =>
      Array.from({ length: count }, (_, index) => ticket({ id: index + 2 }));
    const reasons = (count: number, maxPerGroup: number): string[] =>
      checkMerge(request({ others: others(count) }), asAgent, { enabled: true, maxPerGroup }).problems.map(item => item.reason);
    expect(reasons(9, 10)).toEqual([]);
    expect(reasons(10, 10)).toEqual(['mergeGroupFull']);
    expect(reasons(30, 0)).toEqual([]);
  });

  it.each([
    ['Resolved', 'mergeResolved'], ['Closed', 'mergeFinished'], ['Merged', 'mergeFinished'], ['Spam', 'mergeSpam']
  ] as [TicketStatus, string][])('refuses a ticket with status %s and names it', (status, reason) => {
    const others = [ticket({ id: 2 }), ticket({ id: 3, status })];
    expect(planMerge(request({ others }), asAgent, settings.merge_settings, NOW)).toEqual({ allowed: false, reason, ticketId: 3 });
  });

  it('refuses linked tickets, itself, requesters, a short reason and a switched-off merge', () => {
    const result = (changes: Partial<IMergeRequest>, actor = asAgent, enabled = true): unknown =>
      (planMerge(request(changes), actor, { enabled, maxPerGroup: 10 }, NOW) as { reason?: string }).reason;
    expect(checkMergeable(ticket({ mergedIntoId: 7 }))).toEqual({ allowed: false, reason: 'mergeAlreadyLinked' });
    expect(result({ others: [primary] })).toBe('mergeTooFewTickets');
    expect(result({}, asRequester as typeof asAgent)).toBe('role');
    expect(result({ reason: ' duplicate ' })).toBe('mergeReasonTooShort');
    expect(result({}, asAgent, false)).toBe('mergeDisabled');
  });

  it('marks copies', () => {
    expect(copiedFromMark(12, 40)).toBe('HD-12#40');
    expect(copiedFileName(12, 'log.txt')).toBe('[HD-12]-log.txt');
  });
});

describe('linked tickets', () => {
  it('mirror the main ticket; closing it ends the link as Merged', () => {
    const main = { status: 'Resolved' as const, assignedAgent: ann, resolvedAt: '2027-01-05T10:00:00Z', resolutionHtml: '<p>ok</p>' };
    expect(mirrorFields(main)).toEqual({ ...main });
    expect(mirrorFields({ ...main, status: 'Closed', closedAt: '2027-01-06T10:00:00Z' }))
      .toEqual({ ...main, status: 'Merged', closedAt: '2027-01-06T10:00:00Z' });
    expect(mirrorFields({ status: 'New', resolutionHtml: '' })).toMatchObject({ assignedAgent: null, resolvedAt: null });
  });

  it.each([
    ['raisedFor', 'Resolved', 'Closed', 'closeMain'],
    ['raisedFor', 'Resolved', 'Merged', 'closeMain'],
    ['merge', 'Resolved', 'Merged', 'endLink'],
    ['merge', 'Resolved', 'New', 'reopenMain'],
    ['merge', 'InProgress', 'Escalated', 'escalateMain'],
    ['merge', 'Resolved', 'Escalated', 'restoreMirror'],
    ['merge', 'InProgress', 'Closed', 'restoreMirror'],
    ['merge', 'InProgress', 'InProgress', 'none']
  ] as [ITicketLink['kind'], TicketStatus, TicketStatus, string][])('%s: %s changed to %s gives %s', (kind, written, now, expected) => {
    expect(linkedTicketAction(link({ kind, mirroredStatus: written }), now)).toBe(expected);
    expect(linkedTicketAction(link({ kind, mirroredStatus: written, isOpen: false }), now)).toBe('none');
  });

  it('TKT-12: only the expected person confirms, once, and never by e-mail address', () => {
    const waiting = link({ kind: 'raisedFor', linkedTicketId: undefined, expectedPerson: rita });
    expect(confirmsRaisedTicket(waiting, rita)).toBe(true);
    expect(confirmsRaisedTicket(waiting, { ...rob, email: rita.email })).toBe(false);
    expect(confirmsRaisedTicket({ ...waiting, expectedPerson: { ...rita, id: 0 } }, { ...rita, id: 0 })).toBe(false);
    expect(confirmsRaisedTicket({ ...waiting, linkedTicketId: 4 }, rita)).toBe(false);
  });

  it('TKT-17: replies go to the main ticket and the tickets in the link list only', () => {
    const links = [
      link({ linkedTicketId: 2 }), link({ linkedTicketId: 3, linkedAt: '2027-01-06T10:00:00Z' }),
      link({ linkedTicketId: 4, kind: 'raisedFor', linkedAt: '2027-01-06T10:00:00Z' }),
      link({ linkedTicketId: 5, isOpen: false }), link({ primaryTicketId: 50, linkedTicketId: 6 }),
      link({ kind: 'raisedFor', linkedTicketId: undefined })
    ];
    expect(replyTargets(1, links, '2027-01-05T12:00:00Z')).toEqual([1, 2, 4]);
    expect(expectedMainId(6, links)).toBe(50);
    expect(expectedMainId(99, links)).toBeUndefined();
  });
});
