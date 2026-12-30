import { rolesFromRights, startRole } from './access';
import { articleAge, checkArticleAction } from './articles';
import type { ArticleAction, ArticleStatus } from './articles';
import { articleAudit, attachmentAudit, configAudit, createdAudit, linkedNotifyAudit, urgentCommentAudit } from './audit';
import { toCsv } from './csv';
import { inAgentQueue, inSupervisorQueue, maySee } from './queues';
import type { AgentQueue, SupervisorQueue } from './queues';
import { NOW, ann, asAgent, asRequester, asSupervisor, ben, berlin, rita, rob, ticket } from './testData';
import { parseRefNumber, plainText, samePerson, shorten } from './text';
import type { IActor } from './types';

describe('roles from SharePoint rights', () => {
  const rights = (canAddTickets: boolean, canViewNotes: boolean, canEditSettings: boolean): string =>
    rolesFromRights({ canAddTickets, canViewNotes, canEditSettings }).join();

  it('gives nobody a role by accident', () => {
    expect([rights(false, false, false), rights(true, false, false), rights(true, true, false), rights(true, true, true)])
      .toEqual(['', 'requester', 'requester,agent', 'requester,agent,supervisor']);
    expect(startRole([])).toBeUndefined();
    expect(startRole(['requester', 'agent'], 'supervisor')).toBe('agent');
    expect(startRole(['requester', 'agent'], 'requester')).toBe('requester');
  });
});

describe('articles', () => {
  const actions: ArticleAction[] = ['edit', 'submit', 'approve', 'reject', 'withdraw', 'delete', 'restore', 'restoreVersion'];
  const allowed = (status: ArticleStatus, actor: IActor, author = ann): string =>
    actions.filter(action => checkArticleAction({ status, author }, action, actor, 'reason').allowed).join();

  it('lets agents write and only supervisors publish', () => {
    expect(allowed('Draft', asAgent)).toBe('edit,submit');
    expect(allowed('Draft', asAgent, ben)).toBe('');
    expect(allowed('Published', asAgent, ben)).toBe('edit');
    expect(allowed('Withdrawn', asAgent)).toBe('');
    expect(allowed('Draft', asRequester)).toBe('');
    expect(allowed('In Review', asSupervisor)).toBe('edit,approve,reject,delete,restoreVersion');
    expect(allowed('Published', asSupervisor)).toBe('edit,withdraw,delete,restoreVersion');
    expect(allowed('Withdrawn', asSupervisor)).toBe('delete,restore');
  });

  it('needs a reason for a rejection', () => {
    expect(checkArticleAction({ status: 'In Review', author: ann }, 'reject', asSupervisor, '  '))
      .toEqual({ allowed: false, reason: 'rejectionReasonRequired' });
  });

  it('ages at 90 and 180 days', () => {
    const age = (days: number): string => articleAge({ publishedAt: new Date(NOW.getTime() - days * 86400000).toISOString() }, berlin, NOW);
    expect([0, 89, 90, 179, 180].map(age)).toEqual(['current', 'current', 'reviewSoon', 'reviewSoon', 'outdated']);
    expect(articleAge({}, berlin, NOW)).toBe('current');
  });
});

describe('queues', () => {
  const own = ticket({ id: 1, assignedAgent: ann, status: 'InProgress', dueAt: '2027-01-05T09:00:00Z' });
  const other = ticket({ id: 2, assignedAgent: ben, dueAt: '2027-01-07T09:00:00Z' });
  const free = ticket({ id: 3 });
  const finished = ticket({ id: 4, assignedAgent: ann, status: 'Closed' });
  const spam = ticket({ id: 5, status: 'Spam' });
  const linked = ticket({ id: 6, assignedAgent: ann, mergedIntoId: 1 });
  const all = [own, other, free, finished, spam, linked];

  it('puts every ticket in the right place and linked tickets nowhere', () => {
    const agent = (queue: AgentQueue): number[] => all.filter(item => inAgentQueue(item, queue, ann)).map(item => item.id);
    expect([agent('mine'), agent('unassigned'), agent('others'), agent('resolved')]).toEqual([[1], [3], [2], [4]]);
    const lead = (queue: SupervisorQueue): number[] => all.filter(item => inSupervisorQueue(item, queue, berlin, NOW)).map(item => item.id);
    expect([lead('assigned'), lead('unassigned'), lead('breached'), lead('resolved'), lead('spam')]).toEqual([[1, 2], [3], [1], [4], [5]]);
  });

  it('hides other people\u2019s tickets from requesters', () => {
    expect([maySee(free, asRequester), maySee({ requester: rob }, asRequester), maySee({ requester: rob }, asAgent)]).toEqual([true, false, true]);
  });
});

describe('text and export', () => {
  it('compares people by site ID and by e-mail only when an ID is missing', () => {
    expect(samePerson(rita, { ...rita, email: 'new@contoso.com' })).toBe(true);
    expect(samePerson(rita, { ...rob, email: rita.email })).toBe(false);
    expect(samePerson({ ...rita, id: 0 }, { ...rob, email: 'RITA@contoso.com ' })).toBe(true);
    expect(samePerson({ id: 0, name: '', email: '' }, { id: 0, name: '', email: '' })).toBe(false);
  });

  it('reads ticket numbers', () => {
    expect(['HD-12', '#hd-0012', ' 12 '].map(parseRefNumber)).toEqual([12, 12, 12]);
    expect(['HD-', 'KB-12', '12a', '0', ''].map(parseRefNumber)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('turns HTML into text', () => {
    expect(plainText('<p>A &amp; B</p><ul><li>1&nbsp;2</li></ul>&#x41;&#66;')).toBe('A & B\n1 2\nAB');
    expect(plainText(undefined)).toBe('');
    expect(shorten('abcdef', 4)).toBe('abc\u2026');
  });

  it('protects CSV files against formulas', () => {
    const csv = toCsv(['Ticket', 'Title', 'Hours'], [
      ['HD-1', '=HYPERLINK("x")', -2], ['HD-2', ' +1', 3], ['HD-3', 'a, "b"\nc', undefined], ['HD-4', '@me', 0], ['HD-5', '-1', 0]]);
    expect(csv).toBe('\ufeffTicket,Title,Hours\r\nHD-1,"\'=HYPERLINK(""x"")",-2\r\nHD-2,\' +1,3\r\nHD-3,"a, ""b""\nc",\r\nHD-4,\'@me,0\r\nHD-5,\'-1,0\r\n');
  });

  it('writes audit rows with the number of the ticket', () => {
    const t = ticket();
    expect(createdAudit(t, 'New', 'Assistant')).toMatchObject({ action: 'Created', ticketId: 5, newValue: 'New', details: 'Source: Assistant.' });
    expect(linkedNotifyAudit(t, 2).details).toContain('HD-2');
    expect(urgentCommentAudit(t)).toMatchObject({ action: 'UrgentComment', ticketId: 5 });
    expect(attachmentAudit(t, 'x'.repeat(300) + '.log').newValue).toHaveLength(255);
  });

  it('keeps long configuration values in the details', () => {
    const long = JSON.stringify({ holidays: Array.from({ length: 40 }, () => '2027-01-01') });
    const row = configAudit('Config Updated', 'sla_config', 'Working time changed.', '{}', long);
    expect(row.newValue).toHaveLength(255);
    expect(row.details).toContain(long);
    expect(articleAudit('Withdrawn', { id: 3, title: 'VPN' }, 'Published', 'Withdrawn'))
      .toMatchObject({ title: 'Withdrawn: VPN', articleId: 3 });
  });
});
