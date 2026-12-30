import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import type { ISeedArticle } from '../../data/memory';
import { AppError } from '../../domain';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { basicSeed, HARDWARE, NETWORK, people, VPN } from '../../testing/seed';
import ArticleListScreen from './ArticleListScreen';
import ArticleScreen from './ArticleScreen';
import { readArticleFilters, writeArticleFilters } from './loadArticles';
import { neighboursOf, rememberList } from './readingList';
import { chooseOption } from '../../testing/chooseOption';

jest.setTimeout(20000);

const author = { id: 3, name: people.ana.name, email: people.ana.email };
const article = (id: number, title: string, more: Partial<ISeedArticle> = {}): ISeedArticle => ({
  id, key: `key-${id}`, etag: '1', title, summary: `About ${title}`, status: 'Published', categoryId: NETWORK, categoryName: 'Network',
  subCategoryId: VPN, subCategoryName: 'VPN', tags: ['remote'], author, createdAt: '2026-12-01T09:00:00Z', modifiedAt: '2026-12-01T09:00:00Z',
  publishedAt: `2026-12-${String(id).padStart(2, '0')}T09:00:00Z`, approvedBy: { id: 5, name: people.sue.name, email: people.sue.email }, rejectionReason: '',
  fileName: `KB-${id}.html`, url: `https://contoso.sharepoint.com/sites/helpdesk/HD_KnowledgeDocuments/KB-${id}.html`, fileType: 'html',
  version: '1.0', hasPublishedVersion: true, isArchived: false, html: `<p>Text of ${title}</p>`, ...more
});
const worldWith = (...articles: ISeedArticle[]): ITestWorld => createWorld({ ...basicSeed(), articles });
const list = (world: ITestWorld, query?: Record<string, string>): ReturnType<typeof renderScreen> =>
  renderScreen(<ArticleListScreen />, { role: 'requester', world, path: '/knowledge', query });
const read = (world: ITestWorld, id: string, role: 'requester' | 'agent' = 'requester'): ReturnType<typeof renderScreen> =>
  renderScreen(<ArticleScreen />, { role, world, path: `/knowledge/${id}`, params: { id } });

beforeEach(() => rememberList([]));

describe('article list', () => {
  it('shows published articles only, newest first, for requesters and staff', async () => {
    const world = worldWith(article(1, 'Old VPN'), article(2, 'New VPN'), article(3, 'Secret draft', { status: 'Draft', hasPublishedVersion: false }));
    const { container, unmount } = await list(world);
    expect(await screen.findByRole('link', { name: 'New VPN' })).toHaveAttribute('href', '#/requester/knowledge/key-2');
    expect(screen.getAllByRole('heading', { level: 2 }).map(item => item.textContent)).toEqual(['New VPN', 'Old VPN']);
    expect(screen.queryByText('Secret draft')).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    unmount();
    await renderScreen(<ArticleListScreen />, { role: 'agent', world, path: '/knowledge' });
    await screen.findByRole('link', { name: 'New VPN' });
    expect(screen.queryByText('Secret draft')).not.toBeInTheDocument();
  });

  it('filters by category and search, and keeps both in the address', async () => {
    const world = worldWith(article(1, 'VPN'), article(2, 'Printer', { categoryId: HARDWARE, categoryName: 'Hardware', subCategoryId: undefined, subCategoryName: '' }));
    await list(world);
    await screen.findByRole('link', { name: 'Printer' });
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    await userEvent.click(screen.getByRole('combobox', { name: /^Category/ }));
    await chooseOption('Hardware');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'VPN' })).not.toBeInTheDocument());
    expect(window.location.hash).toBe(`#/requester/knowledge?category=${HARDWARE}`);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'vpn');
    // The word fits an article of another category only.
    expect(await screen.findByText('No articles found')).toBeInTheDocument();
    expect(window.location.hash).toContain('q=vpn');
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: 'VPN' })).toBeInTheDocument();
  });

  it('says that nothing is there and offers a ticket', async () => {
    await list(worldWith());
    expect(await screen.findByText('No published articles')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create ticket' })).toHaveAttribute('href', '#/requester/tickets/new');
  });

  it('pages through many articles', async () => {
    await list(worldWith(...Array.from({ length: 23 }, (_item, index) => article(index + 1, `Article ${index + 1}`))));
    await screen.findByRole('link', { name: 'Article 23' });
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(20);
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByRole('link', { name: 'Article 1' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3);
  });

  it('marks articles from 180 days on', async () => {
    // The clock stands at 14 December 2026.
    await list(worldWith(article(1, 'Day 179', { publishedAt: '2026-06-18T12:00:00Z' }), article(2, 'Day 180', { publishedAt: '2026-06-17T12:00:00Z' })));
    await screen.findByRole('link', { name: 'Day 180' });
    expect(screen.getAllByText('Review recommended')).toHaveLength(1);
    expect(screen.getByText('Review recommended').closest('li')).toHaveTextContent('Day 180');
  });

  it('ignores odd values in the address', () => {
    expect(readArticleFilters({ category: '-1', sub: '3', sort: 'x' })).toEqual({ text: '', categoryId: undefined, subCategoryId: undefined, sort: 'newest' });
    expect(writeArticleFilters(readArticleFilters({ q: 'a', category: '1', sub: '11', sort: 'title' }))).toEqual({ q: 'a', category: '1', sub: '11', sort: 'title' });
  });
});

describe('article', () => {
  it('shows text, facts, files and the way to a ticket', async () => {
    const world = worldWith(article(1, 'VPN', { attachments: [{ fileName: 'Form.docx', url: 'https://contoso.sharepoint.com/Form.docx' }] }));
    const { container } = await read(world, 'key-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'VPN' })).toBeInTheDocument();
    expect(screen.getByText('Text of VPN')).toBeInTheDocument();
    expect(screen.getByText('Network / VPN')).toBeInTheDocument();
    expect(screen.getByText('Sue Supervisor')).toBeInTheDocument();
    const file = screen.getByRole('link', { name: /Form\.docx/ });
    expect(file).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'Create ticket' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to start page' })).toHaveAttribute('href', '#/requester/home');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('makes hostile content harmless', async () => {
    const html = '<p onclick="window.bad=1">Safe text</p><script>window.bad=1</script><img src="x" onerror="window.bad=1">'
      + '<img src="https://tracker.example/p.png" alt="pixel"><a href="javascript:window.bad=1">Run</a><iframe src="https://evil.example"></iframe>'
      + '<form action="https://evil.example"><input name="password"></form><style>body{display:none}</style>';
    const world = worldWith(article(1, '<img src=x onerror=alert(1)>', { html, attachments: [{ fileName: 'bad', url: 'javascript:window.bad=1' }] }));
    const { container } = await read(world, 'key-1');
    await screen.findByText('Safe text');
    expect(container.querySelector('script, iframe, form, img, [onclick], [onerror]')).toBeNull();
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    expect(container.querySelector('.richText style, article style')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(container.innerHTML).not.toMatch(/src="?https:|evil\.example/);
    expect((window as unknown as { bad?: number }).bad).toBeUndefined();
  });

  it('hides unpublished articles from requesters and marks them for staff', async () => {
    const world = worldWith(article(1, 'Secret draft', { status: 'Draft', hasPublishedVersion: false }));
    const { unmount } = await read(world, 'key-1');
    expect(await screen.findByText(/does not exist or is no longer available/)).toBeInTheDocument();
    expect(screen.queryByText(/Secret draft/)).not.toBeInTheDocument();
    unmount();
    await read(world, '1', 'agent');
    expect(await screen.findByText(/This article is not published/)).toBeInTheDocument();
  });

  it('offers the file when it cannot be shown', async () => {
    await read(worldWith(article(1, 'Old form', { fileType: 'other', fileName: 'Form.doc' })), 'key-1');
    expect(await screen.findByText('Preview not available')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Form\.doc/ })).toBeInTheDocument();
  });

  it('leads to the previous and next article of the list', async () => {
    const world = worldWith(article(1, 'One'), article(2, 'Two'), article(3, 'Three'));
    const { unmount } = await list(world);
    await screen.findByRole('link', { name: 'Two' });
    unmount();
    await read(world, 'key-2');
    expect(await screen.findByRole('link', { name: 'Previous: Three' })).toHaveAttribute('href', '#/requester/knowledge/key-3');
    expect(screen.getByRole('link', { name: 'Next: One' })).toBeInTheDocument();
    expect(neighboursOf('unknown')).toEqual({});
  });

  it('shows an error with a way to try again, and says when loading takes long', async () => {
    const world = worldWith(article(1, 'VPN'));
    const { session, unmount } = await renderScreen(<div />, { role: 'requester', world });
    unmount();
    const find = jest.spyOn(Object.getPrototypeOf(session.services.knowledge), 'find').mockRejectedValueOnce(new AppError('offline', 'x'));
    const failed = await read(world, 'key-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Text of VPN')).toBeInTheDocument();
    failed.unmount();

    find.mockImplementationOnce(() => new Promise(() => undefined));
    jest.useFakeTimers();
    try {
      await read(world, 'key-1');
      expect(screen.queryByText(/taking longer than expected/)).not.toBeInTheDocument();
      act(() => { jest.advanceTimersByTime(10001); });
      // The message bar adds its text a moment later, so that screen readers announce it.
      act(() => { jest.advanceTimersByTime(100); });
      expect(screen.getByText(/taking longer than expected/)).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
      find.mockRestore();
    }
  });
});
