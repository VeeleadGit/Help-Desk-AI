/** Fixed data for the tests of this area. The expected figures in the tests were worked out by hand from this table. */
import type { IMemorySeed } from '../../data/memory';
import type { AiSessionOutcome, IAiSession, IPerson, ITicket } from '../../domain';
import { basicSeed, HARDWARE, NETWORK, people } from '../../testing/seed';

const person = ({ id, name, email }: IPerson): IPerson => ({ id, name, email });
const ana = person(people.ana);
const ben = person(people.ben);
/** Left the team: has tickets, but no row in the list of agents. */
export const fay: IPerson = { id: 9, name: 'Fay Former', email: 'fay@contoso.com' };

export function makeTicket(id: number, fields: Partial<ITicket>): ITicket {
  const createdAt = fields.createdAt ?? '2026-12-14T09:00:00Z';
  return {
    id, number: `HD-${id}`, isNumberStored: true, etag: '1', title: `Ticket ${id}`, descriptionHtml: '', priority: 'Medium', status: 'New', type: 'Incident',
    requester: person(people.rita), createdBy: person(people.rita), categoryId: NETWORK, categoryName: 'Network', subCategoryName: '', createdAt, modifiedAt: createdAt,
    isEscalated: false, reopenCount: 0, resolutionHtml: '', satisfactionComment: '', channel: 'Portal', aiAnswerShown: false, aiAnswerText: '', mergedCount: 0,
    hasAttachments: false, ...fields
  };
}

/** The clock of the tests stands on Monday 14 December 2026, 10:00 in London. Work runs from 9 to 18, Monday to Friday. */
export function supervisorSeed(): IMemorySeed {
  const hardware = { categoryId: HARDWARE, categoryName: 'Hardware' };
  return {
    ...basicSeed(),
    tickets: [
      // Overdue by 30 minutes.
      makeTicket(1, { status: 'Assigned', assignedAgent: ana, priority: 'High', createdAt: '2026-12-10T09:00:00Z', dueAt: '2026-12-14T09:30:00Z' }),
      // 9 of 9.5 working hours used: due soon.
      makeTicket(2, { status: 'InProgress', assignedAgent: ben, priority: 'Critical', createdAt: '2026-12-11T10:00:00Z', dueAt: '2026-12-14T10:30:00Z' }),
      // Waits for 121 hours (limit for closing: 120) and for 49 hours (first reminder: 24).
      makeTicket(3, { status: 'Pending', assignedAgent: ana, createdAt: '2026-12-08T09:00:00Z', dueAt: '2026-12-11T09:00:00Z', pendingSince: '2026-12-09T09:00:00Z', ...hardware }),
      makeTicket(4, { status: 'Pending', assignedAgent: ben, createdAt: '2026-12-11T09:00:00Z', dueAt: '2026-12-16T09:00:00Z', pendingSince: '2026-12-12T09:00:00Z' }),
      makeTicket(5, { priority: 'Low', createdAt: '2026-12-14T09:00:00Z', dueAt: '2026-12-21T09:00:00Z', channel: 'Assistant', ...hardware }),
      // Created and resolved in November, closed in December: finished in December.
      makeTicket(6, {
        status: 'Closed', assignedAgent: ana, createdAt: '2026-11-30T10:00:00Z', assignedAt: '2026-11-30T10:00:00Z', resolvedAt: '2026-11-30T12:00:00Z', closedAt: '2026-12-02T09:00:00Z',
        dueAt: '2026-12-01T10:00:00Z', satisfactionScore: 5, satisfactionComment: 'Great help'
      }),
      // Finished late.
      makeTicket(7, {
        status: 'Resolved', assignedAgent: ben, createdAt: '2026-12-01T09:00:00Z', resolvedAt: '2026-12-03T09:00:00Z', dueAt: '2026-12-02T09:00:00Z', satisfactionScore: 3, reopenCount: 1
      }),
      makeTicket(8, { status: 'Spam', createdAt: '2026-12-10T09:00:00Z' }),
      // Linked to ticket 1: in no figure.
      makeTicket(9, { status: 'Assigned', assignedAgent: ana, createdAt: '2026-12-10T10:00:00Z', mergedIntoId: 1 }),
      makeTicket(10, {
        status: 'Closed', assignedAgent: fay, createdAt: '2026-12-04T09:00:00Z', resolvedAt: '2026-12-04T12:00:00Z', closedAt: '2026-12-04T13:00:00Z', dueAt: '2026-12-08T09:00:00Z'
      })
    ],
    audit: [
      { id: 1, action: 'Created', title: 'Ticket Created: HD-1', newValue: 'New', details: 'Source: Portal.', ticketId: 1, at: '2026-12-10T09:00:00Z', by: person(people.rita) },
      { id: 2, action: 'Approved / Published', title: 'VPN guide', oldValue: 'In Review', newValue: 'Published', articleId: 7, articleKey: 'vpn-1', at: '2026-12-11T09:00:00Z', by: person(people.sue) },
      { id: 3, action: 'Config Updated', title: 'sla_days', details: '=HYPERLINK("https://contoso.com")', at: '2026-12-12T09:00:00Z', by: person(people.sue) },
      { id: 4, action: 'Assigned', title: 'Agent Changed: HD-1', newValue: 'Ana Agent', ticketId: 1, at: '2026-12-13T09:00:00Z', by: person(people.sue) },
      { id: 5, action: 'Created', title: 'Ticket Created: HD-90', newValue: 'New', ticketId: 90, at: '2026-08-01T09:00:00Z', by: person(people.ravi) }
    ]
  };
}

/** Test case RPT-3: ten conversations, four of them solved. One has been open for 25 hours. */
export function assistantSessions(): IAiSession[] {
  const outcomes: AiSessionOutcome[] = [
    'solved', 'solved', 'solved', 'solved', 'ticket_created', 'ticket_created', 'ticket_created', 'not_found', 'error', 'open'
  ];
  return outcomes.map((outcome, index) => ({
    id: index + 1, sessionId: `s${index}`, requester: person(people.rita), startedAt: '2026-12-13T09:00:00Z', outcome, question: '', answer: '', reason: '',
    requestId: `req-${index}`, ticketNumber: outcome === 'ticket_created' ? 'HD-5' : ''
  }));
}
