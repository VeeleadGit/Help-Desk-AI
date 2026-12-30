import type { ISeedDocument } from '../../data/memory';
import type { IServices } from '../../services/contracts';
import { AiError } from '../errors';
import { article, createAiWorld } from '../testing/aiWorld';
import { findArticles } from './ArticleFinder';
import { blocksOfHtml, blocksOfText, PICK_LIMITS, pickPassages, splitIntoPassages } from './passages';

const passage = (text: string, heading = ''): { heading: string; text: string } => ({ heading, text });

describe('text of a document', () => {
  it('keeps headings, lists and tables, and joins nothing that a reader sees apart', () => {
    const html = '<h1>VPN</h1><p>First   line<br>second</p><ul><li>One</li><li>Two</li></ul><table><tr><td>Error</td><td>809</td></tr></table><pre>a\n  b</pre>';
    expect(blocksOfHtml(html)).toEqual([
      { level: 1, text: 'VPN' }, { level: 0, text: 'First line\nsecond' }, { level: 0, text: '- One' }, { level: 0, text: '- Two' }, { level: 0, text: 'Error | 809' }, { level: 0, text: 'a\nb' }
    ]);
  });

  it('leaves out what a reader cannot see, because it could be written for the model', () => {
    const html = '<p>Visible</p><script>x()</script><!-- note --><p hidden>one</p><p style="display: none">two</p><p style="font-size:0">three</p><p style="position:absolute;left:-9999px">four</p>'
      + '<p style="opacity: 0">five</p><p aria-hidden="true">six</p><template><p>seven</p></template><p>vis\u200bible \u{e0049}\u{e0067}too</p>';
    expect(blocksOfHtml(html).map(({ text }) => text)).toEqual(['Visible', 'visible too']);
  });

  it('loads and runs nothing', () => {
    const load = jest.spyOn(globalThis, 'Image' as never);
    blocksOfHtml('<img src="https://evil.example/x" onerror="window.hacked=1"><p>Text</p>');
    expect(load).not.toHaveBeenCalled();
    expect(window).not.toHaveProperty('hacked');
    load.mockRestore();
  });

  it('reads headings in plain text', () => {
    expect(blocksOfText('# Title\nIntro\n\n## Part\r\n\r\nText\nmore')).toEqual([{ level: 1, text: 'Title' }, { level: 0, text: 'Intro' }, { level: 2, text: 'Part' }, { level: 0, text: 'Text\nmore' }]);
  });
});

describe('passages', () => {
  it('names the headings above, and never exceeds the size of the contract', () => {
    const blocks = [{ level: 1, text: 'VPN' }, { level: 2, text: 'Errors' }, { level: 0, text: 'Word. '.repeat(1500) }, { level: 2, text: 'Help' }, { level: 0, text: 'Call us.' }];
    const parts = splitIntoPassages(blocks);
    expect(parts[0].heading).toBe('VPN > Errors');
    expect(parts[parts.length - 1]).toEqual(passage('Call us.', 'VPN > Help'));
    expect(Math.max(...parts.map(({ text }) => text.length))).toBeLessThanOrEqual(1800);
    expect(parts.map(({ text }) => text).join(' ').match(/Word/g)).toHaveLength(1500);
    expect(splitIntoPassages([{ level: 1, text: 'Only a title' }])).toEqual([passage('Only a title', 'Only a title')]);
  });

  it('takes the best parts of the best documents, in reading order', () => {
    const documents = [
      { title: 'Printer', passages: [passage('Turn the printer on.')] },
      { title: 'VPN', passages: [passage('About the client.'), passage('Error 809 means that the network blocks the gateway.'), passage('Contact.'), passage('Error 809 on a phone.')] }
    ];
    const picked = pickPassages(documents, ['error 809', 'gateways']);
    expect(picked[0].index).toBe(1);
    expect(picked[0].passages.map(({ text }) => text)).toEqual(expect.arrayContaining(['Error 809 means that the network blocks the gateway.', 'Error 809 on a phone.']));
    const order = documents[1].passages.map(({ text }) => text);
    const places = picked[0].passages.map(({ text }) => order.indexOf(text));
    expect(places).toEqual(places.slice().sort());
  });

  it('stays inside its limits', () => {
    const documents = Array.from({ length: 20 }, (_, i) => ({ title: `VPN ${i}`, passages: Array.from({ length: 30 }, () => passage(`vpn ${'x'.repeat(1700)}`)) }));
    const picked = pickPassages(documents, ['vpn']);
    expect(picked.length).toBeLessThanOrEqual(PICK_LIMITS.documents);
    expect(Math.max(...picked.map(item => item.passages.length))).toBeLessThanOrEqual(PICK_LIMITS.perDocument);
    expect(picked.reduce((sum, item) => sum + item.passages.reduce((all, { text }) => all + text.length, 0), 0)).toBeLessThanOrEqual(PICK_LIMITS.letters);
    expect(pickPassages([], ['vpn'])).toEqual([]);
  });
});

describe('search in SharePoint', () => {
  const SITE = 'https://contoso.sharepoint.com/sites/it';
  const document = (title: string, content: string, changes: Partial<ISeedDocument> = {}): ISeedDocument =>
    ({ title, content, kind: 'html', siteUrl: SITE, url: `${SITE}/Guides/${encodeURIComponent(title)}.html`, modifiedAt: '2026-11-01T09:00:00.000Z', ...changes });
  async function open(documents: ISeedDocument[]): Promise<(person: 'rita' | 'ana') => Pick<IServices, 'knowledge' | 'sources'>> {
    const world = createAiWorld({ articles: [
      article(1, 'Reset the VPN client', '<h2>Steps</h2><p>Sign out of the VPN client.</p>'), article(2, 'VPN handbook', '', { fileType: 'other' }),
      article(3, 'VPN draft', '<p>Not checked yet.</p>', { status: 'Draft', version: '0.1', hasPublishedVersion: false }), article(4, 'VPN for staff', '<p>Staff only.</p>', { readableBy: ['ana@contoso.com'] })
    ] });
    world.db.tables.otherDocuments = documents;
    const source = { siteUrl: SITE, siteTitle: 'IT', libraryId: 'l1', libraryTitle: 'Guides', libraryUrl: `${SITE}/Guides`, siteId: 'contoso.sharepoint.com,a,b', addedBy: 'Sue Supervisor', addedAt: '2026-12-01T09:00:00Z' };
    world.db.tables.aiConnection.sources = [source];
    return person => world.as(person).services;
  }

  it('reads the articles and the knowledge sources with the rights of the person', async () => {
    const as = await open([document('VPN on a phone', '<p>Install the VPN app.</p>'), document('VPN for admins', '<p>Secret.</p>', { readableBy: ['ana@contoso.com'] })]);
    const found = await findArticles(as('rita'), 'My VPN fails', ['vpn', 'client']);
    expect(found.map(({ title }) => title).sort()).toEqual(['Reset the VPN client', 'VPN on a phone']);
    expect(found.filter(({ title }) => title === 'Reset the VPN client')).toMatchObject([
      { url: 'https://contoso.sharepoint.com/sites/helpdesk/HD_KnowledgeDocuments/a1.html', last_modified: '2026-11-02T09:00:00Z', passages: [{ heading: 'Steps', text: 'Sign out of the VPN client.' }] }
    ]);
    expect(JSON.stringify(found)).not.toMatch(/Secret|Staff only|Not checked/);
    expect(JSON.stringify(await findArticles(as('ana'), 'VPN', ['vpn']))).toMatch(/Secret/);
  });

  it('finds nothing without a match, and uses the question when there are no search words', async () => {
    const as = await open([]);
    expect(await findArticles(as('rita'), 'canteen', ['canteen'])).toEqual([]);
    expect(await findArticles(as('rita'), 'VPN client', [])).toHaveLength(1);
  });

  it('goes on with one library when the other fails, and says when none can be read', async () => {
    const as = await open([document('VPN on a phone', '<p>Install the VPN app.</p>')]);
    const services = as('rita');
    services.knowledge.search = () => Promise.reject(new Error('down'));
    expect((await findArticles(services, 'VPN', ['vpn'])).map(({ title }) => title)).toEqual(['VPN on a phone']);
    services.sources.search = () => Promise.reject(new Error('down'));
    await expect(findArticles(services, 'VPN', ['vpn'])).rejects.toEqual(expect.any(AiError));
    await expect(findArticles(services, 'VPN', ['vpn'])).rejects.toMatchObject({ problem: 'articles_unavailable' });
  });
});
