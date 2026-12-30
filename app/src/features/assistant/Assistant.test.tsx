import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import * as React from 'react';
import { createAiWorld, type IAiWorld, type IAiWorldOptions } from '../../ai/testing/aiWorld';
import type { Role } from '../../domain';
import { assistantStrings as strings } from '../../loc';
import { clearTicketDraft, readTicketDraft, saveTicketDraft } from '../../services';
import { renderScreen } from '../../testing/renderScreen';
import { AskArea } from './AskArea';
import { AssistantHost } from './AssistantHost';

expect.extend(toHaveNoViolations);
// Many screens run at the same time in the whole test suite.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(30000);
const QUESTION = 'My VPN does not connect';
beforeEach(() => {
  sessionStorage.clear();
  clearTicketDraft();
});

async function open(options: IAiWorldOptions, role: Role = 'requester', confirm = true): Promise<{ world: IAiWorld; user: ReturnType<typeof userEvent.setup> }> {
  const world = createAiWorld(options);
  const user = userEvent.setup();
  await renderScreen(<AssistantHost />, { role, world });
  await user.click(screen.getByRole('button', { name: 'Open Assistant' }));
  await screen.findByText(options.connected === 'everyone' ? strings.subtitleAi : strings.subtitleSearch);
  if (options.connected === 'everyone' && confirm) {
    await user.click(await screen.findByRole('button', { name: strings.noticeConfirm }));
  }
  return { world, user };
}
async function ask(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.type(screen.getByRole('textbox'), `${text}{Enter}`);
}
const hasTicketButton = (): void => expect(screen.getByRole('button', { name: strings.createTicket })).toBeEnabled();

describe('assistant panel', () => {
  it('shows the notice first; the field appears after "I understand"', async () => {
    const { world, user } = await open({ connected: 'everyone' }, 'requester', false);
    expect(await screen.findByText(strings.noticeNoSecrets)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(strings.noticeArea_eu))).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    hasTicketButton();
    await user.click(screen.getByRole('button', { name: strings.noticeConfirm }));
    expect(screen.getByRole('textbox', { name: strings.questionLabel })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: strings.noticeShow }));
    expect(screen.getByText(strings.noticeNotStored)).toBeInTheDocument();
    expect(world.backend.requests).toHaveLength(0);
  });

  it('answers with label, sources, marks and follow-ups, and is accessible', async () => {
    const { user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    expect(await screen.findByText(strings.aiLabel)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Reset the VPN client/ });
    // SharePoint would download the HTML file, so the article opens in the app.
    expect(link).toHaveAttribute('href', '#/requester/knowledge/key-1');
    await user.click(screen.getByRole('button', { name: 'Source 1: Reset the VPN client' }));
    expect(link).toHaveFocus();
    expect(screen.getByText(strings.announceReady)).toBeInTheDocument();
    hasTicketButton();
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Who can help me/ }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
  });

  it('records "did not help" with a reason and "solved"', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await user.click(await screen.findByRole('button', { name: strings.notHelpful }));
    await user.click(await screen.findByRole('button', { name: strings.reason_outdated }));
    await waitFor(() => expect(world.db.tables.aiSessions[0]).toMatchObject({ outcome: 'not_helpful', reason: 'outdated' }));
    await ask(user, 'VPN again');
    await user.click(await screen.findByRole('button', { name: strings.solved }));
    await waitFor(() => expect(world.db.tables.aiSessions[0].outcome).toBe('solved'));
    expect(screen.getAllByText(strings.thanksSolved)).toHaveLength(2);
  });

  it('asks before an answer is reported', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await user.click(await screen.findByRole('button', { name: strings.report }));
    const dialog = await screen.findByRole('dialog', { name: strings.reportTitle });
    expect(world.db.tables.aiSessions[0].outcome).toBe('open');
    await user.type(within(dialog).getByRole('textbox'), 'Dangerous advice');
    await user.click(within(dialog).getByRole('button', { name: strings.reportConfirm }));
    expect(await screen.findByText(strings.thanksReported)).toBeInTheDocument();
    expect(world.db.tables.notifications).toMatchObject([{ event: 'AI answer reported' }]);
    expect(world.db.tables.aiSessions[0]).toMatchObject({ outcome: 'reported_harmful', reason: 'Dangerous advice', question: '' });
  });

  it.each([
    [503, { code: 'model_unavailable', request_id: 'r-7' }, 'fail_unavailable', strings.retry], [504, '', 'fail_time_out', strings.retry],
    [401, { code: 'interaction_required', claims: 'c' }, 'fail_sign_in', strings.signIn], [403, { code: 'scope_missing' }, 'fail_access', undefined],
    [429, { code: 'monthly_limit', retry_after_seconds: 86400 }, 'fail_monthly_limit', undefined]
  ] as const)('%s: says what happened, shows matching articles and the way to a person', async (status, body, text, button) => {
    const { world, user } = await open({ connected: 'everyone' });
    world.backend.failNext({ status, body });
    await ask(user, QUESTION);
    expect((await screen.findAllByText(new RegExp(strings[text].replace(/[.]/g, '\\.')))).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Reset the VPN client' })).toHaveAttribute('href', '#/requester/knowledge/key-1');
    expect(screen.queryByRole('button', { name: strings.solved })).not.toBeInTheDocument();
    hasTicketButton();
    if (button) {
      await user.click(screen.getByRole('button', { name: button }));
      expect(await screen.findByText(strings.aiLabel)).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('button', { name: strings.retry })).not.toBeInTheDocument();
    }
    // The first call fails and is not repeated; the retry prepares and asks.
    expect(world.backend.requests.map(({ path }) => path)).toEqual(button ? ['/api/prepare', '/api/prepare', '/api/ask'] : ['/api/prepare']);
  });

  it('is honest when nothing was found or a filter stopped the question', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    await ask(user, 'Canteen menu');
    expect(await screen.findByText(strings.notFoundTitle)).toBeInTheDocument();
    world.backend.failNext({ status: 200, body: { outcome: 'blocked', search_words: [], request_id: 'r-1', contract_version: '2.0' } });
    await ask(user, 'Bad words');
    expect(await screen.findByText(strings.blockedTitle)).toBeInTheDocument();
    hasTicketButton();
  });

  it('answers questions about the helpdesk itself, with and without AI', async () => {
    const { user } = await open({ connected: 'everyone' });
    await ask(user, 'How do I escalate my ticket?');
    expect(await screen.findByText(strings.help_escalate_title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: strings.helpOpenTickets })).toHaveAttribute('href', '#/requester/tickets');
    expect(screen.queryByText(strings.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(strings.aiLabel)).not.toBeInTheDocument();
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });

  it('replies to a greeting by itself, without a call and without a question of the person', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    await ask(user, 'Hi');
    expect(await screen.findByText(strings.help_greeting_title)).toBeInTheDocument();
    expect(world.backend.requests.filter(({ path }) => path === '/api/prepare')).toHaveLength(0);
  });

  it('answers questions about the helpdesk itself in the article search', async () => {
    const { user } = await open({});
    await ask(user, 'How do I escalate my ticket?');
    expect(await screen.findByText(strings.help_escalate_title)).toBeInTheDocument();
    expect(screen.queryByText(strings.noArticles)).not.toBeInTheDocument();
  });

  it('works as article search without AI and without error wording', async () => {
    const { world, user } = await open({});
    expect(screen.getByRole('button', { name: strings.sendSearch })).toBeInTheDocument();
    await ask(user, 'canteen');
    expect(await screen.findByText(strings.noArticles)).toBeInTheDocument();
    await ask(user, QUESTION);
    expect(await screen.findByRole('link', { name: 'Reset the VPN client' })).toBeInTheDocument();
    expect(screen.queryByText(/not available|error/i)).not.toBeInTheDocument();
    expect(world.backend.tokenRequests).toHaveLength(0);
  });

  it('keeps a text that is too long and never sends it', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    const box = screen.getByRole('textbox');
    await user.click(box);
    await user.paste('x'.repeat(2001));
    expect(screen.getByRole('alert')).toHaveTextContent('Your question is 1 character too long. The limit is 2000.');
    await user.paste('x');
    expect(screen.getByRole('alert')).toHaveTextContent('2 characters too long');
    await user.keyboard('{Enter}');
    expect(box).toHaveValue('x'.repeat(2002));
    await user.clear(box);
    await user.type(box, 'ab{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(strings.tooShort);
    expect(world.backend.requests).toHaveLength(0);
  });

  it('closes with Escape and keeps text and conversation; a running question can be cancelled', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await screen.findByText(strings.aiLabel);
    await user.type(screen.getByRole('textbox'), 'Half a text');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Open Assistant' }));
    expect(await screen.findByRole('textbox')).toHaveValue('Half a text');
    expect(screen.getByText(strings.aiLabel)).toBeInTheDocument();
    world.backend.hangNext();
    await user.type(screen.getByRole('textbox'), ' more{Enter}');
    await user.click(await screen.findByRole('button', { name: strings.cancel }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Half a text more'));
  });

  it('never leaves the focus on the page body when a button disappears', async () => {
    const { world, user } = await open({ connected: 'everyone' }, 'requester', false);
    const title = await screen.findByRole('heading', { name: strings.noticeTitle });
    await waitFor(() => expect(title).toHaveFocus());
    const box = (): HTMLElement => screen.getByRole('textbox');
    const press = async (name: string | RegExp): Promise<void> => {
      act(() => screen.getByRole('button', { name }).focus());
      await user.keyboard('{Enter}');
    };
    const newest = (): HTMLElement => screen.getAllByRole('article').slice(-1)[0];
    await press(strings.noticeConfirm);
    expect(box()).toHaveFocus();
    await user.keyboard('ab');
    await press(strings.send);
    expect(box()).toHaveFocus();
    await user.clear(box());
    await user.type(box(), QUESTION);
    await press(strings.send);
    await screen.findByText(strings.aiLabel);
    await waitFor(() => expect(newest()).toHaveFocus());
    await press(strings.notHelpful);
    expect(screen.getByRole('button', { name: strings.reason_wrong })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(newest()).toHaveFocus();
    world.backend.failNext({ status: 503, body: { code: 'model_unavailable' } });
    await press(/Who can help me/);
    await screen.findByRole('button', { name: strings.retry });
    await waitFor(() => expect(newest()).toHaveFocus());
    expect(newest()).toHaveAccessibleName(/Who can help me/);
    await press(strings.retry);
    await waitFor(() => expect(screen.queryByRole('button', { name: strings.retry })).not.toBeInTheDocument());
    await waitFor(() => expect(newest()).toHaveFocus());
    await press(strings.solved);
    expect(newest()).toHaveFocus();
    world.backend.hangNext();
    await user.type(box(), QUESTION);
    await press(strings.send);
    await press(strings.cancel);
    await waitFor(() => expect(box()).toHaveValue(QUESTION));
    expect(box()).toHaveFocus();
    // The user has gone back to the box while the answer was written: the focus stays there.
    await press(strings.send);
    act(() => box().focus());
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
    expect(box()).toHaveFocus();
  });

  it('asks before a conversation is removed', async () => {
    const { user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await screen.findByText(strings.aiLabel);
    await user.click(screen.getByRole('button', { name: strings.newConversation }));
    const dialog = await screen.findByRole('dialog', { name: strings.newTitle });
    await user.click(within(dialog).getByRole('button', { name: strings.newKeep }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: strings.newConversation }));
    await user.click(within(await screen.findByRole('dialog', { name: strings.newTitle })).getByRole('button', { name: strings.newConversation }));
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
  });

  it('is modal, and closes when a link inside the app is followed', async () => {
    const { user } = await open({});
    expect(screen.getByRole('dialog', { name: strings.defaultName })).toHaveAttribute('aria-modal', 'true');
    await ask(user, QUESTION);
    const link = await screen.findByRole('link', { name: 'Reset the VPN client' });
    // In a new tab: the panel stays.
    await user.keyboard('{Control>}');
    await user.click(link);
    await user.keyboard('{/Control}');
    expect(screen.getByRole('dialog', { name: strings.defaultName })).toBeInTheDocument();
    await user.click(link);
    expect(window.location.hash).toBe('#/requester/knowledge/key-1');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Open Assistant' }));
    expect(await screen.findByRole('link', { name: 'Reset the VPN client' })).toBeInTheDocument();
  });

  it('says after ten seconds that it takes longer', async () => {
    const { world, user } = await open({ connected: 'everyone' });
    world.backend.hangNext();
    await user.type(screen.getByRole('textbox'), QUESTION);
    jest.useFakeTimers();
    act(() => screen.getByRole('button', { name: strings.send }).click());
    await act(() => jest.advanceTimersByTimeAsync(10100));
    expect(screen.getByText(strings.stillWorking)).toBeInTheDocument();
    await act(() => jest.advanceTimersByTimeAsync(20000));
    // The message bar adds its text a moment later, for screen readers.
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(screen.getAllByText(new RegExp(strings.fail_time_out)).length).toBeGreaterThan(0);
    jest.useRealTimers();
  });

  it('fills the ticket form', async () => {
    const { user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await screen.findByText(strings.aiLabel);
    await user.click(screen.getByRole('button', { name: strings.createTicket }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/new'));
    expect(readTicketDraft()).toMatchObject({ title: QUESTION, categoryId: 1, origin: 'assistant', aiAnswerText: expect.stringContaining(strings.draftSources) });
  });

  it('never replaces a begun ticket without asking', async () => {
    saveTicketDraft({ title: 'My own text', descriptionHtml: '<p>Long</p>', origin: 'user' });
    const { user } = await open({ connected: 'everyone' });
    await ask(user, QUESTION);
    await screen.findByText(strings.aiLabel);
    await user.click(screen.getByRole('button', { name: strings.createTicket }));
    await user.click(await screen.findByRole('button', { name: strings.replaceDraftKeep }));
    await waitFor(() => expect(window.location.hash).toBe('#/requester/tickets/new'));
    expect(readTicketDraft()?.title).toBe('My own text');
  });

  it('lets supervisors pause AI for everyone, and nobody else', async () => {
    const { world, user } = await open({ connected: 'everyone' }, 'supervisor');
    await user.click(screen.getByRole('button', { name: strings.pause }));
    const dialog = await screen.findByRole('dialog', { name: strings.pauseTitle });
    await user.type(within(dialog).getByRole('textbox'), 'Wrong answers');
    await user.click(within(dialog).getByRole('button', { name: strings.pause }));
    expect(await screen.findByText(strings.searchPaused)).toBeInTheDocument();
    expect(world.db.tables.settings.ai_pause).toMatchObject({ paused: true, by: 'Sue Supervisor', reason: 'Wrong answers' });
    await user.click(await screen.findByRole('button', { name: strings.resume }));
    expect(await screen.findByRole('button', { name: strings.send })).toBeInTheDocument();
  });

  it('shows no administration to requesters', async () => {
    await open({ connected: 'everyone' });
    expect(screen.queryByRole('button', { name: strings.pause })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: strings.manageAi })).not.toBeInTheDocument();
  });
});

describe('assistant on the start page', () => {
  const openPage = async (options: IAiWorldOptions): Promise<{ world: IAiWorld; user: ReturnType<typeof userEvent.setup> }> => {
    const world = createAiWorld(options);
    await renderScreen(<><AskArea /><AssistantHost hasButton={false} /></>, { role: 'requester', world });
    return { world, user: userEvent.setup() };
  };

  it('shows the notice with the first question, sends nothing before, and then answers that question', async () => {
    const { world, user } = await openPage({ connected: 'everyone' });
    // At once: the app does not know yet whether AI is on.
    await user.type(screen.getByRole('textbox'), `${QUESTION}{Enter}`);
    await user.click(await screen.findByRole('button', { name: strings.noticeConfirm }));
    expect(await screen.findByText(strings.aiLabel)).toBeInTheDocument();
    expect(world.backend.requests.filter(({ path }) => path === '/api/ask')).toHaveLength(1);
    expect(screen.queryByText(strings.noticeNoSecrets)).not.toBeInTheDocument();
  });

  it('searches the articles with the same question when the user prefers that', async () => {
    const { world, user } = await openPage({ connected: 'everyone' });
    await user.type(screen.getByRole('textbox'), 'VPN{Enter}');
    await user.click(await screen.findByRole('button', { name: strings.noticeDecline }));
    expect(await screen.findByRole('heading', { name: strings.articlesTitle })).toBeInTheDocument();
    expect(world.backend.requests).toHaveLength(0);
  });

  it('needs no notice without AI', async () => {
    const { user } = await openPage({});
    await user.type(screen.getByRole('textbox'), 'VPN{Enter}');
    expect(await screen.findByRole('heading', { name: strings.articlesTitle })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: strings.noticeConfirm })).not.toBeInTheDocument();
  });
});
