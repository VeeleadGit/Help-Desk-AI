import type { ITicket } from '../../domain';
import { filteredQuery, isFiltered, QUEUES, readFilters, roleQuery, switchQueue, withPins, writeFilters } from './queues';
import { inAgentQueue, inSupervisorQueue, type AgentQueue, type SupervisorQueue, WorkingCalendar, defaultSettings } from '../../rules';
import { createWorld } from '../../testing/harness';
import { NETWORK, people, START, VPN } from '../../testing/seed';

const me = people.ana;
const now = START;

describe('queues', () => {
  it('reads and writes the address, and ignores values that do not exist', () => {
    const filters = readFilters({ queue: 'breached', status: 'Closed', priority: 'High', category: '2', agent: '4', from: '2026-12-01', to: 'x', q: ' vpn ' }, 'supervisor');
    expect(filters).toMatchObject({ queue: 'breached', status: undefined, priority: 'High', categoryId: 2, agentId: 4, from: '2026-12-01', to: undefined, sortBy: 'dueAt', sortDescending: false });
    expect(writeFilters(filters)).toEqual({ queue: 'breached', priority: 'High', category: '2', agent: '4', from: '2026-12-01', q: 'vpn' });
    expect(readFilters({ queue: 'breached' }, 'agent').queue).toBe('open');
    expect(readFilters({}, 'agent')).toMatchObject({ sortBy: 'dueAt', sortDescending: false });
    expect(readFilters({ queue: 'resolved' }, 'agent')).toMatchObject({ sortBy: 'id', sortDescending: true });
    expect(readFilters({ agent: '4' }, 'agent').agentId).toBeUndefined();
    expect(isFiltered(readFilters({}, 'agent'))).toBe(false);
    expect(readFilters({ queue: 'waiting' }, 'supervisor')).toMatchObject({ queue: 'waiting', status: undefined });
  });

  it('keeps shared filters when the list changes and drops a status that the other list cannot have', () => {
    const filters = readFilters({ queue: 'mine', status: 'Pending', category: '1', q: 'vpn', sort: 'title' }, 'agent');
    expect(switchQueue(filters, 'resolved', 'agent')).toMatchObject({ queue: 'resolved', status: undefined, categoryId: 1, text: 'vpn', sortBy: 'id', sortDescending: true });
  });

  it('does not let an agent filter replace the owner of a personal list', () => {
    const filters = readFilters({ queue: 'unassigned', agent: '4' }, 'supervisor');
    expect(filteredQuery(filters, 'supervisor', { me, now, agent: people.ben }).assignedTo).toBeNull();
  });

  it('shows pins once, at the top of the first page', () => {
    const [a, b, c] = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(withPins([b], [c, b, a], [2], 1)).toEqual([b, c, a]);
    expect(withPins([b], [a], [2], 2)).toEqual([a]);
  });

  it('finds the same tickets as the rules for every queue', async () => {
    const world = createWorld();
    const rita = world.as('rita', 'requester').services.tickets;
    const sue = world.as('sue', 'supervisor').services.tickets;
    for (let i = 0; i < 12; i++) {
      await rita.create({ title: `T${i}`, descriptionHtml: '', priority: i % 2 ? 'Critical' : 'Low', type: 'Incident', channel: 'Portal', categoryId: i < 9 ? NETWORK : undefined, subCategoryId: i < 9 ? VPN : undefined });
    }
    await sue.changeStatus(1, 'Pending');
    await sue.changeStatus(2, 'Spam');
    await sue.resolve(3, { resolutionHtml: 'Done', createKnowledgeDraft: false });
    await sue.resolve(4, { resolutionHtml: 'Done', createKnowledgeDraft: false });
    await sue.close(4);
    await sue.merge({ primaryId: 5, otherIds: [6], reason: 'The same outage' });
    await sue.changeStatus(10, 'InProgress');
    world.clock.addHours(24 * 3);
    const later = world.clock.now();
    const calendar = new WorkingCalendar(defaultSettings().sla_config, 'Europe/London');
    const all: ITicket[] = world.db.tables.tickets;
    const ids = (tickets: ITicket[]): number[] => tickets.map(ticket => ticket.id).sort((a, b) => a - b);
    for (const queue of QUEUES.agent.filter((name): name is AgentQueue => ['mine', 'unassigned', 'others', 'resolved'].indexOf(name) >= 0)) {
      const { items } = await sue.query({ ...roleQuery(queue, 'agent', { me, now: later }), pageSize: 100 });
      expect([queue, ids(items)]).toEqual([queue, ids(all.filter(ticket => inAgentQueue(ticket, queue, me)))]);
    }
    for (const queue of ['assigned', 'unassigned', 'breached', 'resolved', 'spam'] as SupervisorQueue[]) {
      const { items } = await sue.query({ ...roleQuery(queue, 'supervisor', { me, now: later }), pageSize: 100 });
      const expected = ids(all.filter(ticket => inSupervisorQueue(ticket, queue, calendar, later)));
      expect([queue, ids(items)]).toEqual([queue, expected]);
      expect(expected.length).toBeGreaterThan(0);
    }
  });
});
