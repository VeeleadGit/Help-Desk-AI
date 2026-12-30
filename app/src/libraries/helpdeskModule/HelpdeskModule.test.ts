import { createAiWorld, type IAiWorld } from '../../ai/testing/aiWorld';
import type { AppError, Role } from '../../domain';
import type { people } from '../../testing/seed';
import { HelpdeskRequests, readFiles } from './HelpdeskRequests';

/** Cases LIB-1 to LIB-3 of the test strategy, on in-memory lists with the owner rule of SharePoint. */
let world: IAiWorld;
const as = (person: keyof typeof people, role?: Role): HelpdeskRequests => new HelpdeskRequests(world.as(person, role).parts);
const failure = (work: Promise<unknown>): Promise<AppError> => work.then(() => { throw new Error('No failure'); }, error => error as AppError);
const encoded = btoa('hello');

beforeEach(() => {
  sessionStorage.clear();
  world = createAiWorld();
});

describe('createRequest', () => {
  it('creates a ticket of the signed-in person through the normal service', async () => {
    const created = await as('rita').createRequest({
      title: ' VPN down ', description: '1 < 2 & <b>x</b>\nsecond line', department: 'network', subCategory: 'vpn', priority: 'high',
      attachments: { name: 'log.txt', base64: `data:text/plain;base64,${encoded}` }
    });
    expect(created).toMatchObject({ status: 'Assigned', attachmentsUploaded: 1 });
    expect(created.attachmentWarning).toBeUndefined();
    const { ticket } = await world.as('rita').services.tickets.getDetail(Number(created.referenceNumber.slice(3)));
    expect(ticket).toMatchObject({ title: 'VPN down', priority: 'High', type: 'Incident', channel: 'Assistant', categoryName: 'Network', subCategoryName: 'VPN' });
    expect(ticket.requester.email).toBe('rita@contoso.com');
    expect(ticket.descriptionHtml).not.toContain('<b>');
    const { items } = await world.as('sue').services.audit.query({});
    expect(items.some(entry => entry.ticketId === ticket.id && entry.by.email === 'rita@contoso.com')).toBe(true);
  });

  it.each([
    [{ title: '  ' }], [{ title: 'x'.repeat(201) }], [{ title: 'a', department: 'Payroll' }], [{ title: 'a', department: 'Network', subCategory: 'Laptop' }],
    [{ title: 'a', subCategory: 'VPN' }], [{ title: 'a', priority: 'Urgent' }], [{ title: 'a', ticketType: 'Wish' }]
  ])('refuses %j before anything is stored', async input => {
    expect((await failure(as('rita').createRequest(input))).code).toBe('validation');
    expect(world.db.tables.tickets).toHaveLength(0);
  });

  it('creates the ticket without files that break a rule, and names them', async () => {
    const created = await as('rita').createRequest({
      title: 'Printer', attachments: [{ name: 'a.exe', base64: encoded }, { name: 'b.txt', base64: '%%%' }, { name: 'c.txt', base64: encoded }]
    });
    expect(created.attachmentsUploaded).toBe(1);
    expect(created.attachmentWarning).toContain('a.exe');
    expect(created.attachmentWarning).toContain('b.txt');
  });

  it('stops large and too many files before they are decoded', () => {
    expect(readFiles({ name: 'big.txt', base64: 'A'.repeat(8 * 1024 * 1024) }).problems).toHaveLength(1);
    expect(readFiles(Array.from({ length: 6 }, (_, index) => ({ name: `${index}.txt`, base64: encoded })))).toMatchObject({ files: { length: 5 }, problems: { length: 1 } });
  });
});

describe('own tickets', () => {
  it('lists and filters only the tickets of the person, also for staff', async () => {
    const rita = as('rita');
    await rita.createRequest({ title: 'VPN down', department: 'Network', subCategory: 'VPN' });
    world.clock.addHours(1);
    await rita.createRequest({ title: 'Printer', description: 'Paper jam' });
    await as('ana', 'agent').createRequest({ title: 'Own problem of Ana' });
    expect((await as('rita').getMyRequests()).items.map(item => item.title)).toEqual(['Printer', 'VPN down']);
    expect((await as('ana', 'agent').getMyRequests()).items.map(item => item.title)).toEqual(['Own problem of Ana']);
    expect(await as('rita').getMyRequests({ description: 'PAPER' })).toMatchObject({ appliedFilters: ['description'], items: [{ title: 'Printer' }], isComplete: true });
    expect((await as('rita').getMyRequests({ ticketId: '1' })).items).toHaveLength(1);
    expect((await as('rita').getMyRequests({ status: 'assigned' })).items).toHaveLength(1);
    expect((await as('rita').getMyRequests({ dateRaised: '2026-12-14' })).items).toHaveLength(2);
    expect((await as('rita').getMyRequests({ dateRaised: '2026-12-13' })).items).toHaveLength(0);
  });

  it('answers "not yours" for a foreign ticket, also to staff who could open it', async () => {
    const { referenceNumber } = await as('rita').createRequest({ title: 'Secret of Rita' });
    expect(await as('rita').ownsReference(referenceNumber.toLowerCase())).toBe(true);
    for (const person of ['ravi', 'ana', 'sue'] as const) {
      expect(await as(person, person === 'ravi' ? 'requester' : 'agent').ownsReference(referenceNumber)).toBe(false);
      const error = await failure(as(person).getRequestDetail(referenceNumber));
      expect(error.code).toBe('not_found');
      expect(error.message).not.toContain('Secret');
      expect(error.message.replace(referenceNumber, '')).toBe((await failure(as(person).getRequestDetail('HD-999'))).message.replace('HD-999', ''));
    }
    expect(await as('rita').ownsReference('')).toBe(false);
  });

  it('never returns internal notes, also when an agent asks for the own ticket', async () => {
    const { referenceNumber } = await as('ana', 'agent').createRequest({ title: 'Laptop', department: 'Hardware' });
    const id = Number(referenceNumber.slice(3));
    await world.as('sue', 'supervisor').services.tickets.addNote(id, { html: '<p>hidden note</p>' });
    await world.as('sue', 'supervisor').services.tickets.assign(id, { id: 4, name: 'Ben Agent', email: 'ben@contoso.com' });
    await world.as('ben', 'agent').services.tickets.reply(id, { html: '<p>Please <b>restart</b> it.</p>' });
    const detail = await as('ana', 'agent').getRequestDetail(referenceNumber);
    expect(detail.comments).toEqual([expect.objectContaining({ author: 'Ben Agent', text: 'Please restart it.' })]);
    expect(JSON.stringify(detail)).not.toContain('hidden note');
    expect(detail.fields).toContainEqual({ label: 'Assigned to', value: 'Ben Agent' });
    expect(detail.timeline.map(step => step.state).slice(0, 2)).toEqual(['done', 'done']);
  });

  it('refuses people without access', async () => {
    const nora = as('nora');
    for (const work of [nora.getMyRequests(), nora.createRequest({ title: 'x' }), nora.getAIAnswer('What is a VPN?'), nora.ownsReference('HD-1')]) {
      expect((await failure(work)).code).toBe('access_denied');
    }
  });
});

describe('getFieldOptions', () => {
  it('returns the active values', async () => {
    const rita = as('rita');
    expect((await rita.getFieldOptions('department')).items).toEqual([{ value: 'Network' }, { value: 'Hardware' }]);
    expect((await rita.getFieldOptions('subCategory', { department: 'network' })).items).toEqual([{ value: 'VPN' }]);
    expect((await rita.getFieldOptions('priority')).items).toHaveLength(4);
    expect((await rita.getFieldOptions('ticketType')).items).toHaveLength(4);
    expect((await failure(rita.getFieldOptions('subCategory'))).code).toBe('validation');
    expect((await failure(rita.getFieldOptions('colour'))).code).toBe('validation');
  });
});

describe('getAIAnswer', () => {
  const question = 'How do I reset the VPN client?';
  const readNotice = async (): Promise<void> => {
    const { assistant } = world.as('rita').parts.ai;
    await assistant.refreshAccess();
    await assistant.confirmNotice();
  };

  it('searches without a call or a token when AI is not connected', async () => {
    const answer = await as('rita').getAIAnswer(question);
    expect(answer).toMatchObject({ origin: 'search', citations: [{ title: 'Reset the VPN client' }] });
    expect(world.backend.requests).toHaveLength(0);
    expect(world.backend.tokenRequests).toHaveLength(0);
  });

  it('sends nothing before the person has read the AI notice in the helpdesk', async () => {
    world = createAiWorld({ connected: 'everyone' });
    expect((await as('rita').getAIAnswer(question)).origin).toBe('notice_needed');
    expect(world.backend.requests).toHaveLength(0);
    expect(world.backend.tokenRequests).toHaveLength(0);
  });

  it('answers with sources after the notice', async () => {
    world = createAiWorld({ connected: 'everyone' });
    await readNotice();
    const answer = await as('rita').getAIAnswer(question, [{ question: 'Hello?', answer: 'Hi' }]);
    expect(answer.origin).toBe('ai');
    expect(answer.citations[0]).toMatchObject({ title: 'Reset the VPN client' });
    expect(world.backend.requests.filter(request => request.path === '/api/ask')).toHaveLength(1);
  });

  it.each([[503, undefined], [429, 'user_limit_reached'], [403, 'access_refused']])('searches after a failure with status %d, with one request only', async (status, code) => {
    world = createAiWorld({ connected: 'everyone' });
    await readNotice();
    world.backend.failNext({ status, body: code ? { code } : undefined });
    const answer = await as('rita').getAIAnswer(question);
    expect(answer).toMatchObject({ origin: 'search', citations: [{ title: 'Reset the VPN client' }] });
    expect(world.backend.requests.filter(request => request.method === 'POST')).toHaveLength(1);
  });
});
