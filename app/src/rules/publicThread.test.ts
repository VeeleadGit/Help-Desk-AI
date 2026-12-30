import { addToThread, parseThread, requesterBell, threadEntryId, threadEvent } from './publicThread';
import type { IThreadEntry } from './publicThread';

const entry = (id: string, at: string, html: string = '<p>Hi</p>'): IThreadEntry => ({ id, at, by: 'Ann Agent', kind: 'reply', html });
const a = entry('10', '2027-01-04T10:00:00Z');
const b = entry('11', '2027-01-04T11:00:00Z');

describe('public thread (TKT-13)', () => {
  it('sorts by time and never keeps an entry twice', () => {
    const result = addToThread([b], [a, { ...b, html: '<p>New text</p>' }]);
    expect(result.entries.map(item => item.id)).toEqual(['10', '11']);
    expect(result.entries[1].html).toBe('<p>New text</p>');
    expect(result.overflow).toEqual([]);
    expect(parseThread(result.json)).toEqual(result.entries);
  });

  it('gives the same result when two writers add at the same time', () => {
    const c = entry('12', '2027-01-04T12:00:00Z');
    expect(addToThread(addToThread([a], [b]).entries, [c]).json).toBe(addToThread(addToThread([a], [c]).entries, [b]).json);
  });

  it('stays within the limit and hands back the oldest entries', () => {
    const exact = addToThread([], [a, b]).json.length;
    expect(addToThread([a], [b], exact + 1).overflow).toEqual([]);
    const cut = addToThread([a], [b], exact - 1);
    expect(cut.overflow).toEqual([a]);
    expect(cut.entries).toEqual([b]);
    const huge = addToThread([], [entry('1', a.at, 'x'.repeat(60001)), b]);
    expect(huge.json.length).toBeLessThanOrEqual(60000);
    expect(huge.overflow).toHaveLength(1);
  });

  it('survives damaged content', () => {
    expect(parseThread('{"id":1}')).toEqual([]);
    expect(parseThread('not json')).toEqual([]);
    expect(parseThread(undefined)).toEqual([]);
    expect(parseThread(JSON.stringify([a, null, 5, { ...a, at: 'x' }, { ...a, kind: 'script' }]))).toEqual([a]);
  });
});

describe('bell of the requester', () => {
  const status = { ...entry(threadEntryId('status', 'Resolved', '2027-01-05T10:00:00Z'), '2027-01-05T10:00:00Z'), kind: 'status' as const };

  it('names the event', () => {
    expect(threadEvent(status)).toBe('Resolved');
    expect(threadEvent(a)).toBe('Reply');
    expect(threadEvent({ id: 'x', kind: 'status' })).toBe('In Progress');
  });

  it('shows the newest first, knows what was read and respects the switches', () => {
    const tickets = [{ id: 7, thread: [a, status] }, { id: 8, thread: [b] }];
    const items = requesterBell(tickets, { lastReadAt: '2027-01-04T10:30:00Z', readIds: ['8/11'] }, () => true);
    expect(items.map(item => [item.ticketId, item.event, item.isRead])).toEqual([
      [7, 'Resolved', false], [8, 'Reply', true], [7, 'Reply', true]]);
    expect(requesterBell(tickets, { readIds: [] }, event => event !== 'Reply')).toHaveLength(1);
  });
});
