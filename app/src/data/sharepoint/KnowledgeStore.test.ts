jest.mock('mammoth', () => ({
  convertToHtml: async ({ arrayBuffer }: { arrayBuffer: ArrayBuffer }) => ({ value: `<p>${new TextDecoder().decode(arrayBuffer)}</p>` })
}));

import type { IArticle, IArticleInput } from '../../domain';
import { articleFromFile, articleToFile, searchWords, slug } from './articleFiles';
import { LIST } from './listNames';
import { AGENT, AGENT2, type ISession, REQUESTER, SUPERVISOR, World } from './testing/world';

const input = (fields: Partial<IArticleInput> = {}): IArticleInput => ({ title: 'Reset the VPN', html: '<p>Restart it</p>', summary: 'Short', tags: ['vpn', 'network'], ...fields });
const word = (fileName: string, text: string): { fileName: string; content: Blob } => ({ fileName, content: new Blob([text]) });

describe('Articles on SharePoint', () => {
  let world: World;
  let agent: ISession['data']['knowledge'];
  let supervisor: ISession['data']['knowledge'];
  let requester: ISession['data']['knowledge'];

  beforeEach(async () => {
    world = new World();
    await world.setUp();
    world.letStaffWriteKnowledge();
    agent = world.as(AGENT).data.knowledge;
    supervisor = world.as(SUPERVISOR).data.knowledge;
    requester = world.as(REQUESTER).data.knowledge;
  });

  const publish = (article: IArticle): Promise<IArticle> =>
    supervisor.publish(article.id, { status: 'Published', publishedAt: '2026-12-23T10:00:00.000Z', approvedBy: { id: 0, name: 'Sam', email: SUPERVISOR } });

  it('creates a draft that only staff can see', async () => {
    const draft = await agent.create(input({ attachments: [word('Form & guide.docx', 'form')] }));
    expect(draft).toMatchObject({
      title: 'Reset the VPN', summary: 'Short', status: 'Draft', tags: ['vpn', 'network'], fileType: 'html', hasPublishedVersion: false, isArchived: false, author: { email: AGENT }
    });
    expect(draft.fileName).toBe(`reset-the-vpn-${draft.key.slice(0, 8)}.html`);
    expect(await supervisor.getContent(draft.id)).toMatchObject({ html: '<p>Restart it</p>', canDisplay: true, attachments: [{ fileName: 'Form _ guide.docx' }] });
    expect((await supervisor.query({})).items.map(item => item.id)).toEqual([draft.id]);
    expect((await requester.query({ statuses: ['Draft'] })).items).toEqual([]);
    await expect(requester.get(draft.id)).rejects.toMatchObject({ code: 'not_found' });
    expect(await requester.getByKey(draft.key)).toBeUndefined();
  });

  it('changes text and columns in one new version', async () => {
    const draft = await agent.create(input());
    const updated = await agent.update(draft.id, { title: 'Reset VPN', html: '<p>New</p>', tags: ['a, b'], subCategoryId: null }, { status: 'In Review' });
    expect(updated).toMatchObject({ title: 'Reset VPN', status: 'In Review', tags: ['a b'], key: draft.key });
    expect(Number(updated.version.split('.')[1])).toBe(Number(draft.version.split('.')[1]) + 1);
    expect((await agent.getContent(draft.id)).html).toBe('<p>New</p>');
    const asWord = await agent.update(draft.id, { document: word('text.docx', 'Word text') }, {});
    expect(asWord).toMatchObject({ fileType: 'docx', fileName: draft.fileName.replace('.html', '.docx') });
    expect((await agent.getContent(draft.id)).html).toBe('<p>Word text</p>');
  });

  it('undoes a change that failed half way', async () => {
    const draft = await agent.create(input());
    world.server.intercept = (method, path) => (method === 'MERGE' && /items\(/.test(path) ? { status: 400 } : undefined);
    await expect(agent.update(draft.id, { html: '<p>Lost</p>' }, {})).rejects.toMatchObject({ code: 'unexpected' });
    world.server.intercept = undefined;
    expect((await agent.getContent(draft.id)).html).toBe('<p>Restart it</p>');
    expect(world.server.list(LIST.knowledge).items.every(item => !item.checkedOutBy)).toBe(true);
    world.server.list(LIST.knowledge).items.find(item => item.id === draft.id)!.checkedOutBy = 999;
    await expect(agent.update(draft.id, { html: '<p>x</p>' }, {})).rejects.toMatchObject({ code: 'conflict' });
  });

  it('publishes article and files; a newer draft stays hidden', async () => {
    const draft = await agent.create(input({ attachments: [word('form.docx', 'form')] }));
    await expect(agent.publish(draft.id, { status: 'Published' })).rejects.toMatchObject({ code: 'access_denied' });
    const published = await publish(draft);
    expect(published).toMatchObject({ status: 'Published', version: '1.0', hasPublishedVersion: true, approvedBy: { email: SUPERVISOR }, publishedAt: '2026-12-23T10:00:00.000Z' });
    expect(await requester.getContent(draft.id)).toMatchObject({ html: '<p>Restart it</p>', attachments: [{ fileName: 'form.docx' }] });

    await agent.update(draft.id, { html: '<p>Secret draft</p>' }, { status: 'Draft' }).catch(() => undefined);
    await supervisor.update(draft.id, { html: '<p>Secret draft</p>', attachments: [word('form.docx', 'new form')] }, { status: 'Draft' });
    expect(await requester.getContent(draft.id)).toMatchObject({ html: '<p>Restart it</p>', article: { status: 'Published', version: '1.0' } });
    expect(await supervisor.get(draft.id)).toMatchObject({ status: 'Draft', hasPublishedVersion: true });
    expect((await requester.query({})).items).toHaveLength(1);
    // Publishing twice, for example after an interruption, is no problem.
    await publish(draft);
    expect(await publish(draft)).toMatchObject({ status: 'Published' });
  });

  it('accepts files that somebody uploaded with SharePoint', async () => {
    const library = world.as(SUPERVISOR).site.web.getFolderByServerRelativePath('/sites/helpdesk/HD_KnowledgeDocuments');
    await library.files.addUsingPath('Printer setup.docx', new Blob(['Plug it in']) as never);
    const [uploaded] = (await supervisor.query({ statuses: ['Draft'] })).items;
    expect(uploaded).toMatchObject({ title: 'Printer setup', status: 'Draft', fileType: 'docx' });
    expect(await supervisor.getByKey(uploaded.key)).toMatchObject({ id: uploaded.id });
    const published = await publish(uploaded);
    expect(published).toMatchObject({ key: uploaded.key, title: 'Printer setup', summary: 'Plug it in', status: 'Published' });
    expect(await requester.getByKey(uploaded.key)).toMatchObject({ id: uploaded.id });
    expect(await requester.getByUrl(uploaded.url)).toMatchObject({ id: uploaded.id });
    expect(await requester.getByUrl('https://contoso.sharepoint.com/sites/other/file.html')).toBeUndefined();
  });

  it('lists versions and restores an old one as a draft', async () => {
    const draft = await agent.create(input());
    await publish(draft);
    await supervisor.update(draft.id, { html: '<p>Second</p>' }, { status: 'Draft' });
    await publish(draft);
    const versions = await supervisor.listVersions(draft.id);
    expect(versions[0]).toMatchObject({ version: '2.0', isPublished: true, modifiedBy: { email: SUPERVISOR } });
    expect(versions.map(version => version.version)).toContain('1.0');
    expect(await supervisor.getVersionHtml(draft.id, '1.0')).toBe('<p>Restart it</p>');
    expect(await supervisor.getVersionHtml(draft.id, '2.0')).toBe('<p>Second</p>');
    const restored = await supervisor.restoreVersion(draft.id, '1.0');
    expect(restored).toMatchObject({ status: 'Draft', key: draft.key });
    expect(restored.approvedBy).toBeUndefined();
    expect((await supervisor.getContent(draft.id)).html).toBe('<p>Restart it</p>');
    expect((await requester.getContent(draft.id)).html).toBe('<p>Second</p>');
    expect((await supervisor.listVersions(draft.id))[0].comment).toBe('Restored from 1.0');
  });

  it('withdraws an article with its files and restores it without its approval', async () => {
    const draft = await agent.create(input({ attachments: [word('form.docx', 'form'), word('list.docx', 'list')] }));
    await publish(draft);
    world.server.intercept = (_method, path) => (/movecopyutil/i.test(path) && world.server.list(LIST.archive).items.some(item => /form\.docx$/.test(item.path ?? '')) ? { status: 423 } : undefined);
    const { article, remainingFiles } = await supervisor.archive(draft.id);
    expect(article).toMatchObject({ isArchived: true, status: 'Withdrawn', key: draft.key, title: 'Reset the VPN', hasPublishedVersion: false });
    expect(remainingFiles).toEqual(['list.docx']);
    world.server.intercept = undefined;
    expect(await supervisor.archiveFiles(article.id)).toEqual([]);
    expect((await supervisor.getContent(article.id, true)).attachments.map(item => item.fileName).sort()).toEqual(['form.docx', 'list.docx']);
    expect(world.server.list(LIST.knowledge).items.filter(item => item.path?.indexOf(draft.key) !== -1)).toEqual([]);

    expect((await requester.query({})).items).toEqual([]);
    expect(await requester.getByKey(draft.key)).toBeUndefined();
    expect(await agent.getByKey(draft.key)).toMatchObject({ isArchived: true });
    expect((await requester.query({ archived: true }).catch(error => error)).code).toBe('access_denied');
    expect((await supervisor.query({ archived: true })).items).toHaveLength(1);

    const back = await supervisor.unarchive(article.id);
    expect(back).toMatchObject({ isArchived: false, status: 'Draft', key: draft.key, hasPublishedVersion: false, title: 'Reset the VPN' });
    expect((await supervisor.getContent(back.id)).attachments).toHaveLength(2);
    expect((await supervisor.query({ archived: true })).items).toEqual([]);
    expect((await requester.query({})).items).toEqual([]);
    await expect(requester.get(back.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('names the files that stay readable when the archived article cannot be read', async () => {
    const draft = await publish(await agent.create(input({ attachments: [word('form.docx', 'form')] })));
    world.server.intercept = (_method, path) => (path.indexOf(`getFileByServerRelativePath(decodedUrl='/sites/helpdesk/HD_KnowledgeArchive`) >= 0 ? { status: 503 } : undefined);
    const { article, remainingFiles } = await supervisor.archive(draft.id);
    expect(article).toMatchObject({ isArchived: true, key: draft.key });
    expect(remainingFiles).toEqual(['form.docx']);
  });

  it('refuses to replace the unpublished draft of a colleague', async () => {
    const bea = world.as(AGENT2).data.knowledge;
    const article = await publish(await supervisor.create(input()));
    await agent.update(article.id, { html: '<p>Proposal of Alex</p>' }, { status: 'In Review' });
    // Bea still sees the published version.
    expect((await bea.getContent(article.id)).html).toBe('<p>Restart it</p>');
    await expect(bea.update(article.id, { html: '<p>Proposal of Bea</p>' }, { status: 'In Review' })).rejects.toMatchObject({ code: 'conflict' });
    expect((await supervisor.getContent(article.id)).html).toBe('<p>Proposal of Alex</p>');
  });

  it('says that the article itself could not be moved', async () => {
    const draft = await publish(await agent.create(input()));
    world.server.intercept = (_method, path) => (/movecopyutil/i.test(path) ? { status: 423 } : undefined);
    await expect(supervisor.archive(draft.id)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('deletes article and files, and single files', async () => {
    const draft = await agent.create(input({ attachments: [word('a.docx', 'a'), word('b.docx', 'b')] }));
    await supervisor.removeAttachment(draft.id, 'A.docx');
    expect((await supervisor.getContent(draft.id)).attachments.map(item => item.fileName)).toEqual(['b.docx']);
    await expect(agent.recycle(draft.id, false)).rejects.toMatchObject({ code: 'access_denied' });
    await supervisor.recycle(draft.id, false);
    expect(world.server.list(LIST.knowledge).items.filter(item => !item.isFolder)).toEqual([]);
  });

  it('filters, sorts and counts', async () => {
    const [category] = await world.as(AGENT).data.reference.listCategories();
    const first = await agent.create(input({ title: 'B printer', categoryId: category.id, tags: ['paper'] }));
    const second = await agent.create(input({ title: 'A mouse', attachments: [word('paper.docx', 'x')] }));
    await publish(second);
    expect((await supervisor.query({ sortBy: 'title' })).items.map(item => item.id)).toEqual([second.id, first.id]);
    expect((await supervisor.query({ text: 'PAPER' })).items.map(item => item.id)).toEqual([first.id]);
    expect((await supervisor.query({ categoryId: category.id })).items[0]).toMatchObject({ id: first.id, categoryName: category.name });
    expect(await supervisor.count({})).toBe(2);
    expect(await supervisor.count({ statuses: ['Published'] })).toBe(1);
    expect(await supervisor.count({ authorEmail: AGENT, text: 'mouse' })).toBe(1);
    expect((await supervisor.query({ published: { from: '2026-12-01T00:00:00Z' } })).items.map(item => item.id)).toEqual([second.id]);
    const page = await supervisor.query({ pageSize: 1 });
    expect((await supervisor.query({ pageSize: 1, cursor: page.nextCursor })).items).toHaveLength(1);
  });

  it('shows search hits only after reading them as the current user', async () => {
    const hidden = await agent.create(input({ title: 'Hidden' }));
    const shown = await publish(await agent.create(input({ title: 'Shown' })));
    world.server.searchHits = [hidden.id, 999, shown.id];
    expect((await requester.search('how do I reset the vpn', 5)).map(item => item.id)).toEqual([shown.id]);
    expect(await requester.search('  ?! ', 5)).toEqual([]);
  });
});

describe('Article files', () => {
  it('wraps and unwraps the text', async () => {
    const reader = new FileReader();
    const text = await new Promise<string>(resolve => { reader.onload = () => resolve(String(reader.result)); reader.readAsText(articleToFile('A <b> & c', '<p>x</p>')); });
    expect(text).toContain('<title>A &lt;b> &amp; c</title>');
    expect(articleFromFile(text)).toBe('<p>x</p>');
    expect(articleFromFile('<p>only</p>')).toBe('<p>only</p>');
    expect(articleFromFile('<BODY class="x"><p>y</p>')).toBe('<p>y</p>');
  });

  it('makes safe names and search words', () => {
    expect(slug('  Über VPN: "Reset"?  ')).toBe('uber-vpn-reset');
    expect(slug('???')).toBe('article');
    expect(searchWords('VPN" OR path:"https://x" vpn is NOT it')).toEqual(['vpn', 'path', 'https']);
    // Filler words would make every article a hit. They count only when nothing else is left.
    expect(searchWords('Docking station does not detect the second monitor')).toEqual(['docking', 'station', 'detect', 'second', 'monitor']);
    expect(searchWords('what does it do')).toEqual(['what', 'does']);
    expect(searchWords('IT')).toEqual(['it']);
  });
});
