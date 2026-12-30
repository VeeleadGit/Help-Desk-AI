import type { ICategory, ISubCategory } from '../domain';
import { answerToText, parseAnswer } from './answerFormat';
import { ASK_LIMITS, buildAskRequest, buildPrepareRequest, checkQuestion, shorten } from './askRequest';
import type { ArticleText, AskResponse } from './contract';
import { buildTicketDraft, matchCategory } from './ticketSuggestion';
import { checkHealth, compareVersions } from './versions';
import { AiError } from './errors';

const category = (id: number, name: string, isActive = true): ICategory => ({ id, name, description: '', iconName: '', sortOrder: id, isActive, agents: [] });
const sub = (id: number, name: string, categoryId: number, isActive = true): ISubCategory => ({ id, name, categoryId, isActive });

describe('question to the backend', () => {
  const base = { question: ' Why? ', history: [], categories: [], subCategories: [], sessionId: 's', requestId: 'r', appVersion: '1.0.0.0' };
  const articles: ArticleText[] = [{ title: 'VPN', url: 'https://contoso.sharepoint.com/a', passages: [{ text: 'Sign in again.' }] }];

  it('counts characters without the spaces around them', () => {
    expect(['VPN', ' VP ', 'x'.repeat(2000), 'x'.repeat(2001)].map(checkQuestion)).toEqual([undefined, 'too_short', undefined, 'too_long']);
  });

  it('sends the last five turns and shortens long answers', () => {
    const history = [1, 2, 3, 4, 5, 6].map(n => ({ question: `q${n}`, answer: 'word '.repeat(1200) }));
    const { conversation_history: sent, question } = buildAskRequest({ ...base, history }, articles);
    expect(question).toBe('Why?');
    expect(sent.map(turn => turn.question)).toEqual(['q2', 'q3', 'q4', 'q5', 'q6']);
    expect(Math.max(...sent.map(turn => turn.answer.length))).toBeLessThanOrEqual(ASK_LIMITS.answer);
  });

  it('names the topic in a question after an earlier turn, and only there', () => {
    const history = [{ question: 'What is wrong with this printer?', answer: 'Switch it on.' }];
    const ask = (question: string, words: string[], turns = history): string => buildAskRequest({ ...base, question, history: turns }, articles, undefined, words).question;
    expect(ask(' What is next? ', ['printer', '0x00000709'])).toBe('What is next?\n[Topic of the conversation: printer, 0x00000709]');
    expect(ask('What is next?', ['printer'], [])).toBe('What is next?');
    expect(ask('What is next?', [])).toBe('What is next?');
    expect(ask('What is next?', ['a]\n[b'])).toBe('What is next?\n[Topic of the conversation: a b]');
    // The words of the person are never cut for it.
    expect(ask('x'.repeat(ASK_LIMITS.maxQuestion), ['printer'])).toBe('x'.repeat(ASK_LIMITS.maxQuestion));
    expect(ask('Next?', ['y'.repeat(900)]).length).toBeLessThan(400);
  });

  it('keeps every list inside the contract', () => {
    const categories = Array.from({ length: 60 }, (_, i) => category(i + 1, `Category ${i + 1}`));
    const many = Array.from({ length: 60 }, (_, i) => sub(100 + i, `Sub ${i}`, 1));
    const request = buildAskRequest({ ...base, categories: [category(99, 'x'.repeat(101)), category(98, 'Old', false), ...categories], subCategories: many }, articles);
    expect(request.categories).toHaveLength(50);
    expect(request.categories[0]).toMatchObject({ name: 'Category 1' });
    expect(request.categories[0].subcategories).toHaveLength(50);
    const long = categories.slice(0, 10).flatMap(item => Array.from({ length: 50 }, (_, i) => sub(1000 + i, `${'n'.repeat(90)}${i}`, item.id)));
    expect(buildAskRequest({ ...base, categories: categories.slice(0, 10), subCategories: long }, articles).categories.every(item => item.subcategories.length === 0)).toBe(true);
  });

  it('sends the files with the first call only, and the text about them with the second', () => {
    const attachments = [{ name: 'a.log', media_type: 'text/plain' as const, data: 'eA==' }];
    expect(buildPrepareRequest({ ...base, attachments })).toMatchObject({ question: 'Why?', client_request_id: 'r', attachments });
    const ask = buildAskRequest({ ...base, attachments }, articles, 'a.log: x');
    expect(ask).toMatchObject({ client_request_id: 'r', articles, attachment_summary: 'a.log: x' });
    expect(ask).not.toHaveProperty('attachments');
  });

  it('fits into 256 KB in every script', () => {
    const history = Array.from({ length: 5 }, () => ({ question: '\u0001'.repeat(2000), answer: '\u0001'.repeat(1500) }));
    const full = Array.from({ length: 6 }, () => ({ title: '\u6f22'.repeat(300), url: 'https://contoso.sharepoint.com/a', passages: [1, 2].map(() => ({ heading: '\u6f22'.repeat(300), text: '\u6f22'.repeat(1800) })) }));
    const request = buildAskRequest({ ...base, history, categories: [category(1, 'Network')], subCategories: Array.from({ length: 50 }, (_, i) => sub(i, `${'\u6f22'.repeat(90)}${i}`, 1)) }, full);
    expect(new TextEncoder().encode(JSON.stringify(request)).length).toBeLessThanOrEqual(ASK_LIMITS.bodyBytes);
  });

  it('shortens at a word', () => expect(shorten('one two three four', 15)).toBe('one two three\u2026'));
});

describe('answer format', () => {
  it('knows paragraphs, lists, bold, code and source marks only', () => {
    expect(parseAnswer('Open **Settings** [1].\n\n1. First\n2. Then `cmd` [2] [9]\n\n- a\n- b\n\n```\nx < 1\n```', [1, 2])).toEqual([
      { kind: 'paragraph', content: [{ kind: 'text', text: 'Open ' }, { kind: 'bold', text: 'Settings' }, { kind: 'text', text: ' ' }, { kind: 'source', ref: 1 }, { kind: 'text', text: '.' }] },
      { kind: 'list', isOrdered: true, start: 1, items: [[{ kind: 'text', text: 'First' }], [{ kind: 'text', text: 'Then ' }, { kind: 'code', text: 'cmd' }, { kind: 'text', text: ' ' }, { kind: 'source', ref: 2 }, { kind: 'text', text: ' ' }]] },
      { kind: 'list', isOrdered: false, start: 1, items: [[{ kind: 'text', text: 'a' }], [{ kind: 'text', text: 'b' }]] },
      { kind: 'code', text: 'x < 1' }
    ]);
  });

  it('leaves links, images and HTML as plain text', () => {
    const text = '<img src=x onerror=1> [link](https://evil.example) ![p](https://evil.example/x)';
    expect(parseAnswer(text, [1])).toEqual([{ kind: 'paragraph', content: [{ kind: 'text', text }] }]);
    expect(answerToText('**Bold** and `code`')).toBe('Bold and code');
  });
});

describe('ticket suggestion', () => {
  const categories = [category(1, 'Network'), category(2, 'Hardware', false)];
  const subCategories = [sub(11, 'VPN', 1), sub(21, 'Laptop', 2), sub(12, 'Old', 1, false)];
  const texts = { questions: 'Asked:', sources: 'Sources:' };
  const response: AskResponse = {
    status: 'answered', outcome: 'answered', answer: 'Sign **out** [1]', sources: [{ ref: 1, title: 'Reset', url: 'https://contoso.sharepoint.com/a', source_type: 'knowledge_base' }],
    follow_up_questions: [], subject: 'VPN fails', description: 'It says <error>\nsince today', category: 'network', subcategory: 'VPN', suggested_priority: 'High',
    show_resolution_buttons: true, request_id: 'r', contract_version: '1.0'
  };

  it('uses active categories and matching sub-categories only', () => {
    const match = (name: string, subName: string): object => matchCategory({ category: name, subcategory: subName }, categories, subCategories);
    expect(match('Network', 'vpn ')).toEqual({ categoryId: 1, subCategoryId: 11 });
    expect(match('Network', 'Laptop')).toEqual({ categoryId: 1, subCategoryId: undefined });
    expect(match('Network', 'Old')).toEqual({ categoryId: 1, subCategoryId: undefined });
    expect(match('Hardware', 'Laptop')).toEqual({});
    expect(match('Invented', 'VPN')).toEqual({});
  });

  it('fills the form and escapes text', () => {
    const draft = buildTicketDraft({ questions: ['VPN?', 'And now?'], response, sessionId: 's1', categories, subCategories, texts });
    expect(draft).toMatchObject({ title: 'VPN fails', priority: 'High', categoryId: 1, subCategoryId: 11, origin: 'assistant', aiSessionId: 's1' });
    expect(draft.descriptionHtml).toBe('<p>It says &lt;error&gt;</p><p>since today</p><p>Asked:</p><ul><li>VPN?</li><li>And now?</li></ul>');
    expect(draft.aiAnswerText).toBe('Sign out [1]\n\nSources:\n[1] Reset');
  });

  it('never presents a failure or "nothing found" as an answer', () => {
    expect(buildTicketDraft({ questions: ['My VPN\nis down'], categories, subCategories, texts })).toEqual({
      title: 'My VPN is down', descriptionHtml: '<p>My VPN</p><p>is down</p>', priority: undefined, origin: 'assistant', aiSessionId: undefined, aiAnswerText: undefined
    });
    const notFound = buildTicketDraft({ questions: ['q'], response: { ...response, status: 'not_found', answer: '' }, categories, subCategories, texts });
    expect(notFound).toMatchObject({ title: 'VPN fails', aiAnswerText: undefined });
  });
});

describe('versions', () => {
  const supported = { app: '1.0.0.0', minimumBackend: '1.0.0', contract: '1.0' };
  const check = (backend_version: string, contract_version: string, min_client_version = '1.0.0', status: 'ok' | 'not_configured' = 'ok'): string => {
    try {
      checkHealth({ status, backend_version, contract_version, min_client_version }, supported);
      return 'fits';
    } catch (error) {
      return (error as AiError).problem;
    }
  };
  it('compares numbers, not text', () => {
    expect(compareVersions('1.10.0', '1.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0', '1.0.0.0')).toBe(0);
  });
  it('accepts a newer minor contract and refuses other pairs', () => {
    expect([check('1.0.0', '1.0'), check('1.4.0', '1.7'), check('2.0.0', '2.0'), check('0.9.9', '1.0'), check('1.0.0', '1.0', '1.1.0'), check('1.0.0', '1.0', '1.0.0', 'not_configured')])
      .toEqual(['fits', 'fits', 'contract_unsupported', 'backend_too_old', 'app_too_old', 'backend_not_configured']);
  });
});
