import { AppError } from '../../domain';
import { article, createAiWorld, type IAiWorld, type IAiWorldOptions } from '../testing/aiWorld';
import type { AssistantController } from './AssistantController';
import { readAnswer } from './readAnswer';
import type { ITurn } from './types';

const texts = { questions: 'Questions:', sources: 'Sources:' };
const QUESTION = 'My VPN does not connect';

beforeEach(() => sessionStorage.clear());

async function start(options: IAiWorldOptions, person: 'rita' | 'ana' | 'sue' = 'rita', confirm = true): Promise<{ world: IAiWorld; assistant: AssistantController }> {
  const world = createAiWorld(options);
  const { assistant } = world.as(person).parts.ai;
  await assistant.start();
  if (confirm && assistant.getState().isNoticeNeeded) {
    await assistant.confirmNotice();
  }
  return { world, assistant };
}
const last = (assistant: AssistantController): ITurn => {
  const { turns } = assistant.getState();
  return turns[turns.length - 1];
};

describe('who may use AI', () => {
  it.each([
    ['never connected', {}, 'none'], ['off', { connected: 'off' }, 'off'], ['administrators only', { connected: 'admins' }, 'admins']
  ] as const)('%s: searches without any call to a backend and without a token', async (_name, options, reason) => {
    const { world, assistant } = await start(options);
    expect(assistant.getState().access).toMatchObject({ mode: 'search', reason });
    await assistant.ask(QUESTION);
    expect(last(assistant).result).toMatchObject({ kind: 'search', articles: [{ title: 'Reset the VPN client' }] });
    expect(world.backend.requests).toHaveLength(0);
    expect(world.backend.tokenRequests).toHaveLength(0);
    expect(world.db.tables.aiSessions).toHaveLength(0);
  });

  it('lets the owner try it while it is limited to administrators', async () => {
    const { assistant } = await start({ connected: 'admins' }, 'sue');
    expect(assistant.getState().access.mode).toBe('ai');
  });

  it('is hidden by the pause of a supervisor and comes back', async () => {
    const { world, assistant } = await start({ connected: 'everyone' }, 'sue');
    await assistant.setPaused(true, 'Wrong answers');
    expect(assistant.getState().access).toMatchObject({ mode: 'search', reason: 'paused', pause: { by: 'Sue Supervisor', reason: 'Wrong answers' } });
    await assistant.ask(QUESTION);
    expect(world.backend.requests).toHaveLength(0);
    await assistant.setPaused(false);
    expect(assistant.getState().access.mode).toBe('ai');
  });

  it('never uses an address that was changed in the list, and requests no token', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    const row = world.db.tables.aiConnection.connection as { code: { endpoint: string } };
    row.code.endpoint = 'https://attacker.example';
    const { assistant } = world.as('rita').parts.ai;
    await assistant.start();
    expect(assistant.getState().access).toMatchObject({ mode: 'search', reason: 'invalid', problem: 'code_address' });
    await assistant.ask(QUESTION);
    expect(world.backend.tokenRequests).toHaveLength(0);
  });

  it('becomes a normal search when AI was switched off after the page was opened', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    world.backend.settings.state = 'off';
    await assistant.ask(QUESTION);
    expect(last(assistant).result.kind).toBe('search');
    expect(assistant.getState().access).toMatchObject({ mode: 'search', reason: 'off' });
  });
});

describe('notice', () => {
  it('comes before anything is sent, once per person, and again after a change', async () => {
    const { world, assistant } = await start({ connected: 'everyone' }, 'rita', false);
    expect(assistant.getState()).toMatchObject({ isNoticeNeeded: true, notice: { area: 'eu', storesQuestions: false } });
    await assistant.ask(QUESTION);
    expect(world.backend.requests).toHaveLength(0);
    expect(assistant.getState().text).toBe(QUESTION);
    await assistant.confirmNotice();
    await assistant.ask();
    expect(last(assistant).result.kind).toBe('answer');

    sessionStorage.clear();
    const again = world.as('rita').parts.ai.assistant;
    await again.start();
    expect(again.getState().isNoticeNeeded).toBe(false);
    world.db.tables.settings.aibot_settings = { fileUploadLimit: 5, storeQuestions: true, storeQuestionsDays: 14 };
    const changed = world.as('rita').parts.ai.assistant;
    await changed.start();
    expect(changed.getState()).toMatchObject({ isNoticeNeeded: true, notice: { storesQuestions: true, storeDays: 14 } });
  });

  it('does not come back when it was answered while the access was read again', async () => {
    for (const isConfirmed of [true, false]) {
      sessionStorage.clear();
      const { assistant } = await start({ connected: 'everyone' }, 'rita', false);
      const reading = assistant.refreshAccess();
      if (isConfirmed) {
        assistant.confirmNotice().catch(() => undefined);
      } else {
        assistant.declineAi();
      }
      await reading;
      expect(assistant.getState()).toMatchObject({ isNoticeNeeded: false, access: { mode: isConfirmed ? 'ai' : 'search' } });
    }
  });

  it('can be declined: search only', async () => {
    const { world, assistant } = await start({ connected: 'everyone' }, 'rita', false);
    assistant.declineAi();
    await assistant.ask(QUESTION);
    expect(last(assistant).result.kind).toBe('search');
    expect(world.backend.requests).toHaveLength(0);
  });
});

describe('questions', () => {
  it('opens HTML articles in the app and leaves other files to SharePoint', async () => {
    const html = await start({ connected: 'everyone' });
    await html.assistant.ask(QUESTION);
    expect(last(html.assistant).result).toMatchObject({ sources: [{ articleKey: 'key-1' }] });
    const url = 'https://contoso.sharepoint.com/sites/helpdesk/HD_KnowledgeDocuments/a1.docx';
    const word = await start({ connected: 'everyone', articles: [article(1, 'Reset the VPN client', '<p>Sign out of the VPN client.</p>', { url, fileType: 'docx' })] });
    await word.assistant.ask(QUESTION);
    const { result } = last(word.assistant);
    expect(result).toMatchObject({ kind: 'answer', sources: [{ url }] });
    expect(result.kind === 'answer' && result.sources[0].articleKey).toBeFalsy();
  });

  it('shows an answer with sources and sends the earlier turns', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    expect(await assistant.ask('VP')).toBe('too_short');
    expect(await assistant.ask('x'.repeat(2001))).toBe('too_long');
    await assistant.ask(QUESTION);
    await assistant.ask('And with the VPN on my phone?');
    const { result } = last(assistant);
    expect(result).toMatchObject({ kind: 'answer', isPartial: false, sources: [{ ref: 1, title: 'Reset the VPN client', url: expect.stringContaining('https://contoso.sharepoint.com/') }] });
    expect(world.backend.requests.map(({ path }) => path)).toEqual(['/api/prepare', '/api/ask', '/api/prepare', '/api/ask']);
    // Both calls of a question count once.
    expect(world.backend.settings.monthly_questions_used).toBe(2);
    expect(world.backend.requests[3].body).toMatchObject({
      articles: [{ title: 'Reset the VPN client', passages: [{ text: 'Sign out of the VPN client, then sign in again.' }] }],
      question: expect.stringMatching(/^And with the VPN on my phone\?\n\[Topic of the conversation: .*vpn.*\]$/), conversation_history: [{ question: QUESTION, answer: expect.stringContaining('Sign out') }],
      categories: [{ name: 'Network', subcategories: ['VPN'] }, { name: 'Hardware', subcategories: ['Laptop'] }], client_version: '2.0.0'
    });
  });

  it.each([
    [401, { code: 'interaction_required', claims: 'c1' }, 'sign_in'], [403, '', 'access_refused'], [429, { code: 'user_daily_limit', retry_after_seconds: 60 }, 'user_limit'],
    [503, { code: 'model_unavailable', request_id: 'r-9' }, 'unavailable'], [504, '', 'time_out'], [200, 'broken', 'unavailable']
  ])('%s: one request, matching articles, no verdict and no "solved"', async (status, body, problem) => {
    const { world, assistant } = await start({ connected: 'everyone' });
    world.backend.failNext({ status, body });
    await assistant.ask(QUESTION);
    expect(world.backend.requests).toHaveLength(1);
    expect(last(assistant).result).toMatchObject({ kind: 'failed', failure: { problem }, articles: [{ title: 'Reset the VPN client' }] });
    await assistant.rate(last(assistant).id, 'solved');
    await assistant.whenLogged();
    expect(world.db.tables.aiSessions.map(row => row.outcome)).toEqual([problem === 'user_limit' ? 'limit' : 'error']);
    expect(await assistant.createTicketDraft(texts)).toMatchObject({ title: QUESTION, aiAnswerText: undefined });
  });

  it('passes the challenge of Conditional Access on after the click, with the same request ID', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    world.backend.failNext({ status: 401, body: { code: 'interaction_required', claims: '{"a":1}' } });
    await assistant.ask(QUESTION);
    await assistant.retry(last(assistant).id);
    expect(world.backend.tokenRequests[1].claims).toBe('{"a":1}');
    expect(assistant.getState().turns).toHaveLength(1);
    expect(last(assistant)).toMatchObject({ question: QUESTION, result: { kind: 'answer' } });
    const ids = world.backend.requests.map(item => (item.body as { client_request_id: string }).client_request_id);
    expect(ids[0]).toBe(ids[1]);
  });

  it('can be cancelled; the question comes back and nothing is shown later', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    world.backend.hangNext();
    const waiting = assistant.ask(QUESTION);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(assistant.getState().working).toMatchObject({ question: QUESTION });
    assistant.close();
    assistant.cancel();
    await waiting;
    expect(assistant.getState()).toMatchObject({ isOpen: false, text: QUESTION, turns: [], working: undefined, announcement: 'cancelled' });
  });

  it('does not bring an old question into a new conversation', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    world.backend.hangNext();
    const waiting = assistant.ask(QUESTION);
    await new Promise(resolve => setTimeout(resolve, 20));
    assistant.newConversation();
    await waiting;
    expect(assistant.getState()).toMatchObject({ text: '', turns: [] });
  });

  it('comes back after a sign-in page, for the same person only', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    await assistant.ask(QUESTION);
    world.backend.hangNext();
    assistant.ask('Second question').catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, 20));
    const saved = sessionStorage.getItem('helpdesk.assistant') as string;
    const same = world.as('rita').parts.ai.assistant;
    await same.start();
    expect(same.getState()).toMatchObject({ isOpen: true, isRestored: true, text: 'Second question', turns: [{ question: QUESTION }] });
    expect(world.backend.requests).toHaveLength(3);
    sessionStorage.setItem('helpdesk.assistant', saved);
    const other = world.as('ana', 'requester').parts.ai.assistant;
    await other.start();
    expect(other.getState()).toMatchObject({ isOpen: false, turns: [] });
  });

  it('says when no library can be read, and still answers when categories or the log fail', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    const { parts } = world.as('rita');
    const { assistant } = parts.ai;
    await assistant.start();
    await assistant.confirmNotice();
    const broken = (): Promise<never> => Promise.reject(new AppError('throttled', 'busy'));
    parts.services.aiLog.save = broken;
    parts.services.configuration.listCategories = broken;
    await assistant.ask(QUESTION);
    expect(last(assistant).result.kind).toBe('answer');
    parts.services.knowledge.search = broken;
    parts.services.sources.search = broken;
    await assistant.ask(QUESTION);
    expect(last(assistant).result).toMatchObject({ kind: 'failed', failure: { problem: 'articles_unavailable' }, articles: undefined });
  });
});

describe('outcome', () => {
  it('writes one row for three questions, and a new one after "solved"', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    for (const text of [QUESTION, 'VPN again', 'VPN a third time']) {
      await assistant.ask(text);
    }
    await assistant.rate(last(assistant).id, 'solved');
    await assistant.whenLogged();
    expect(world.db.tables.aiSessions).toMatchObject([{ outcome: 'solved', question: '', answer: '', requester: { email: 'rita@contoso.com' } }]);
    await assistant.ask('VPN on another day');
    await assistant.rate(last(assistant).id, 'not_helpful', 'outdated');
    await assistant.whenLogged();
    expect(world.db.tables.aiSessions.map(row => [row.outcome, row.reason])).toEqual([['solved', ''], ['not_helpful', 'outdated']]);
  });

  it('stores texts only when this is switched on', async () => {
    const world = createAiWorld({ connected: 'everyone' });
    world.db.tables.settings.aibot_settings = { fileUploadLimit: 5, storeQuestions: true, storeQuestionsDays: 30 };
    const { assistant } = world.as('rita').parts.ai;
    await assistant.start();
    await assistant.confirmNotice();
    await assistant.ask(QUESTION);
    await assistant.ask('VPN again');
    await assistant.whenLogged();
    expect(world.db.tables.aiSessions).toMatchObject([{ outcome: 'open', question: `${QUESTION}\nVPN again`, answer: expect.stringContaining('Sign out') }]);
  });

  it('logs "nothing found" and blocked questions as such', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    await assistant.ask('Where is the canteen menu');
    expect(last(assistant).result.kind).toBe('not_found');
    // Without an article there is no second call.
    expect(world.backend.requests.map(({ path }) => path)).toEqual(['/api/prepare']);
    world.backend.failNext({ status: 200, body: { outcome: 'blocked', search_words: [], request_id: 'r', contract_version: '2.0' } });
    await assistant.ask('Something bad');
    await assistant.whenLogged();
    expect(last(assistant).result.kind).toBe('blocked');
    expect(world.db.tables.aiSessions).toMatchObject([{ outcome: 'blocked' }]);
  });

  it('tells the supervisors about a reported answer and keeps the report when a ticket follows', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    await assistant.ask(QUESTION);
    await assistant.rate(last(assistant).id, 'reported');
    expect(world.db.tables.aiSessions).toMatchObject([{ outcome: 'reported_harmful' }]);
    expect(world.db.tables.notifications).toMatchObject([{ event: 'AI answer reported', toRole: 'supervisor' }]);
    expect(await assistant.createTicketDraft(texts)).toMatchObject({ aiSessionId: undefined, aiAnswerText: expect.any(String) });
  });

  it('gives the ticket the open questions, the answer and the session', async () => {
    const { world, assistant } = await start({ connected: 'everyone' });
    expect(await assistant.createTicketDraft(texts)).toBeUndefined();
    await assistant.ask('How do I print over VPN');
    await assistant.rate(last(assistant).id, 'solved');
    await assistant.ask(QUESTION);
    const draft = await assistant.createTicketDraft(texts);
    expect(draft).toMatchObject({ title: QUESTION, categoryId: 1, subCategoryId: 11, priority: 'Medium', origin: 'assistant', aiAnswerText: expect.stringContaining('[1] Reset the VPN client') });
    expect(draft?.descriptionHtml).not.toContain('print');
    // The backend repeats the question; the line that the app added to it stays out of the ticket.
    expect(world.backend.requests[3].body).toMatchObject({ question: expect.stringContaining('[Topic of the conversation:') });
    expect(JSON.stringify(draft)).not.toContain('Topic of the conversation');
    const { services } = world.as('rita');
    const { ticket } = await services.tickets.create({ title: 'VPN', descriptionHtml: '', priority: 'Medium', type: 'Incident', channel: 'Assistant', aiSessionId: draft?.aiSessionId });
    expect(world.db.tables.aiSessions[1]).toMatchObject({ outcome: 'ticket_created', ticketNumber: ticket.number });
  });

  it('takes the typed text when nothing was asked yet', async () => {
    const { assistant } = await start({});
    assistant.setText('Printer is <broken>');
    expect(await assistant.createTicketDraft(texts)).toMatchObject({ title: 'Printer is <broken>', descriptionHtml: '<p>Printer is &lt;broken&gt;</p>', aiSessionId: undefined });
  });
});

describe('reading an answer', () => {
  const base = { status: 'answered', outcome: 'answered', answer: 'Text [1]', subject: '', description: '', category: '', subcategory: '', follow_up_questions: [], show_resolution_buttons: true, request_id: 'r', contract_version: '1.0' };
  const source = { ref: 1, title: 'A', url: 'https://contoso.sharepoint.com/a', source_type: 'knowledge_base' };
  const read = (changes: object): ReturnType<typeof readAnswer> => readAnswer({ ...base, sources: [source], ...changes } as never, 'https://contoso.sharepoint.com');

  it('treats unknown values like the status and never claims an answer without a source', () => {
    expect(read({ outcome: 'something_new' }).kind).toBe('answer');
    expect(read({ outcome: 'partly_covered' })).toMatchObject({ kind: 'answer', isPartial: true });
    expect(read({ status: 'new_status' }).kind).toBe('not_found');
    expect(read({ sources: [] }).kind).toBe('not_found');
    expect(read({ sources: undefined, answer: undefined, follow_up_questions: undefined }).kind).toBe('not_found');
  });

  it.each(['http://contoso.sharepoint.com/a', 'https://evil.example/a', 'https://contoso.sharepoint.com.evil.example/a', 'data:text/html,x', 'https://x@contoso.sharepoint.com/a', ''])(
    'shows a source without a link when its address is %s', url => {
      expect(read({ sources: [{ ...source, url }] })).toMatchObject({ kind: 'answer', sources: [{ title: 'A', url: undefined }] });
    });
});

it('empties old question texts once a day in the browser of a supervisor', async () => {
  const world = createAiWorld({ connected: 'everyone', articles: [article(1, 'a', '<p>b</p>')] });
  world.db.tables.settings.aibot_settings = { fileUploadLimit: 5, storeQuestions: true, storeQuestionsDays: 30 };
  await world.as('rita').services.aiLog.save({ sessionId: 's', outcome: 'solved', question: 'secret', answer: 'text' });
  world.clock.addHours(31 * 24);
  await world.as('rita').parts.ai.runHousekeeping();
  await world.as('ana', 'agent').parts.ai.runHousekeeping();
  expect(world.db.tables.aiSessions[0].question).toBe('secret');
  const sue = world.as('sue');
  await sue.parts.ai.runHousekeeping();
  expect(world.db.tables.aiSessions[0]).toMatchObject({ question: '', answer: '', outcome: 'solved' });
  expect(await sue.services.configuration.get('ai_text_cleanup')).toMatchObject({ by: 'Sue Supervisor', removed: 1 });
  const cleanUp = jest.spyOn(sue.services.aiLog, 'cleanUp');
  await sue.parts.ai.runHousekeeping();
  expect(cleanUp).not.toHaveBeenCalled();
});
