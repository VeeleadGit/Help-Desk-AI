import type { IArticle, IArticleInput } from '../domain';
import { createWorld, type ITestSession, type ITestWorld } from '../testing/harness';
import { NETWORK, people, VPN } from '../testing/seed';

const input: IArticleInput = { title: 'Reset the VPN', html: '<p>Restart the client.</p>', categoryId: NETWORK, subCategoryId: VPN, tags: ['vpn'] };
const word = (fileName: string, size: number = 10): { fileName: string; content: Blob } => ({ fileName, content: new Blob(['x'.repeat(size)]) });

/** Lets one store function answer differently. */
function replaceStore(session: ITestSession, name: string, answer: (...args: never[]) => unknown): void {
  const real = session.data.knowledge;
  session.data.knowledge = new Proxy(real, { get: (target, key) => (key === name ? answer : Reflect.get(target, key)) });
}
async function publishedArticle(world: ITestWorld, extra: Partial<IArticleInput> = {}): Promise<IArticle> {
  const ana = world.as('ana', 'agent').services.knowledge;
  const { id } = await ana.createDraft({ ...input, ...extra }, { submit: true });
  return (await world.as('sue').services.knowledge.publish(id)).article as IArticle;
}

describe('knowledge articles', () => {
  describe('review (KB-1)', () => {
    it('goes from draft to review, back with a reason, and to review again', async () => {
      const world = createWorld();
      const [ana, sue] = [world.as('ana', 'agent').services, world.as('sue').services];
      const { id } = await ana.knowledge.createDraft(input);
      await expect(sue.knowledge.reject(id, 'Too short')).rejects.toMatchObject({ rule: 'transition' });
      expect(await ana.knowledge.submit(id)).toMatchObject({ status: 'In Review' });
      await expect(sue.knowledge.reject(id, '  ')).rejects.toMatchObject({ rule: 'rejectionReasonRequired' });
      expect(await sue.knowledge.reject(id, 'Too short')).toMatchObject({ status: 'Draft', rejectionReason: 'Too short' });
      expect(await ana.knowledge.updateDraft(id, { html: '<p>Longer</p>' }, { submit: true })).toMatchObject({ status: 'In Review', rejectionReason: '' });
      const events = (await sue.notifications.list('supervisor')).items.map(item => item.event).sort();
      expect(events).toEqual(['Resubmitted', 'Submitted for Approval']);
      const mine = (await ana.notifications.list('agent')).items.find(item => item.event === 'Rejected / Returned');
      expect(mine?.message).toContain('returned for revision by Sue Supervisor');
      expect(mine?.articleKey).toBe((await ana.knowledge.find(String(id))).key);
    });

    it('offers each role only its own steps', async () => {
      const world = createWorld();
      const [ana, ben, sue, rita] = [
        world.as('ana', 'agent'), world.as('ben', 'agent'), world.as('sue'), world.as('rita')
      ].map(session => session.services.knowledge);
      const draft = await ana.createDraft(input);
      expect(await ana.getActions(draft)).toMatchObject({ edit: true, submit: true, approve: false, delete: false });
      expect(await ben.getActions(draft)).toMatchObject({ edit: false, submit: false, approve: false });
      expect(await sue.getActions(draft)).toMatchObject({ edit: true, submit: true, approve: true, reject: false, withdraw: false, delete: true, restore: false });
      expect(Object.values(await rita.getActions(draft))).not.toContain(true);
      await expect(ben.updateDraft(draft.id, { title: 'Mine' })).rejects.toMatchObject({ rule: 'role' });
      await expect(rita.createDraft(input)).rejects.toMatchObject({ rule: 'role' });
      await expect(ana.removeAttachment(draft.id, 'a.docx')).rejects.toMatchObject({ rule: 'role' });
    });
  });

  it('sends a change of somebody else\'s article straight to review, and keeps the published text online (KB-3)', async () => {
    const world = createWorld();
    const article = await publishedArticle(world);
    const updated = await world.as('ben', 'agent').services.knowledge.updateDraft(article.id, { html: '<p>Better text</p>' });
    expect(updated).toMatchObject({ status: 'In Review', author: { email: people.ana.email }, hasPublishedVersion: true });
    expect((await world.as('rita').services.knowledge.getContent(article.id)).html).toContain('Restart the client');
  });

  it('refuses to overwrite the draft that somebody saved in the meantime', async () => {
    const world = createWorld();
    const [ana, sue] = [world.as('ana', 'agent').services.knowledge, world.as('sue').services.knowledge];
    const draft = await ana.createDraft(input);
    await sue.updateDraft(draft.id, { title: 'Reset the VPN client' }, { basedOnVersion: draft.version });
    await expect(ana.updateDraft(draft.id, { title: 'Other' }, { basedOnVersion: draft.version })).rejects.toMatchObject({ code: 'conflict' });
    expect((await ana.find(draft.key)).title).toBe('Reset the VPN client');
  });

  it('checks titles, texts and files, and clears a sub-category', async () => {
    const world = createWorld();
    const { knowledge } = world.as('ana', 'agent').services;
    await expect(knowledge.createDraft({ ...input, title: ' ' })).rejects.toMatchObject({ rule: 'titleRequired' });
    await expect(knowledge.createDraft({ ...input, html: '<p> </p>' })).rejects.toMatchObject({ rule: 'emptyText' });
    await expect(knowledge.createDraft({ ...input, attachments: [word('a.pdf')] })).rejects.toMatchObject({ rule: 'files' });
    await expect(knowledge.createDraft({ ...input, attachments: [word('a.docx', 0)] })).rejects.toMatchObject({ rule: 'files' });
    await expect(knowledge.createDraft({ title: 'Old', document: word('a.doc'), tags: [] })).rejects.toMatchObject({ rule: 'files' });
    const draft = await knowledge.createDraft({ ...input, attachments: ['1', '2', '3', '4'].map(name => word(`${name}.docx`)) });
    await expect(knowledge.updateDraft(draft.id, { attachments: [word('5.docx'), word('6.docx')] })).rejects.toMatchObject({ rule: 'files' });
    // The same name replaces a file, so the number stays at five.
    await knowledge.updateDraft(draft.id, { attachments: [word('5.doc'), word('1.docx')], subCategoryId: null });
    const content = await knowledge.getContent(draft.id);
    expect(content.attachments.map(file => file.fileName).sort()).toEqual(['1.docx', '2.docx', '3.docx', '4.docx', '5.doc']);
    expect(content.article).toMatchObject({ categoryId: NETWORK, subCategoryId: undefined, subCategoryName: '' });
  });

  it('counts calendar days for filters and hints (KB-9)', async () => {
    const world = createWorld();
    const article = await publishedArticle(world);
    const { knowledge } = world.as('sue').services;
    const matches = async (): Promise<string[]> => {
      const groups: [string, number, number | undefined][] = [['fresh', 0, 29], ['current', 30, 89], ['review', 90, undefined]];
      const result: string[] = [];
      for (const [name, fewest, most] of groups) {
        const published = await knowledge.getDaysAgoRange(fewest, most);
        if ((await knowledge.query({ published })).items.length > 0) {
          result.push(name);
        }
      }
      return result;
    };
    for (const [days, name, needsReview, isOutdated] of [
      [29, 'fresh', false, false], [30, 'current', false, false], [89, 'current', false, false], [90, 'review', true, false],
      [179, 'review', true, false], [180, 'review', true, true]
    ] as const) {
      // Late in the evening: whole days count, not 24 hours.
      world.clock.time = Date.parse('2026-12-14T22:30:00Z') + days * 86400000;
      expect([days, await knowledge.getAgeInDays(article.publishedAt), await matches()]).toEqual([days, days, [name]]);
      expect([days, knowledge.needsReview(article), knowledge.isPossiblyOutdated(article)]).toEqual([days, needsReview, isOutdated]);
    }
  });

  describe('withdrawing (KB-4, KB-5)', () => {
    it('names an article that could not be moved until it is gone', async () => {
      const world = createWorld();
      const { id } = await publishedArticle(world);
      const sue = world.as('sue');
      const store = sue.data.knowledge;
      replaceStore(sue, 'archive', () => Promise.reject(new Error('locked')));
      expect(await sue.services.knowledge.withdraw(id)).toMatchObject({ isStillVisible: true });
      expect((await sue.services.knowledge.getOpenWork()).stillVisible.map(article => article.id)).toEqual([id]);
      expect((await world.as('ana', 'agent').services.knowledge.getOpenWork()).stillVisible).toEqual([]);
      sue.data.knowledge = store;
      await sue.services.knowledge.withdraw(id);
      expect((await sue.services.knowledge.getOpenWork()).stillVisible).toEqual([]);
    });

    it('remembers attached files that stayed behind, and refuses to restore or delete before they are gone', async () => {
      const world = createWorld();
      const article = await publishedArticle(world, { attachments: [word('Guide.docx')] });
      const sue = world.as('sue');
      const { knowledge, configuration } = sue.services;
      const store = sue.data.knowledge;
      replaceStore(sue, 'archive', async (id: number) => ({ ...(await store.archive(id)), remainingFiles: ['Guide.docx'] }));
      let left = ['Guide.docx'];
      const withFiles = sue.data.knowledge;
      sue.data.knowledge = new Proxy(withFiles, { get: (target, key) => (key === 'archiveFiles' ? () => Promise.resolve(left) : Reflect.get(target, key)) });
      const change = await knowledge.withdraw(article.id);
      expect(change).toMatchObject({ isStillVisible: false, remainingFiles: ['Guide.docx'] });
      expect((await knowledge.getOpenWork()).leftFiles).toEqual([{ articleKey: article.key, title: article.title, fileNames: ['Guide.docx'] }]);
      // Versions before 2.0 wrote only the item IDs; the files stay in the list.
      await configuration.set('index_cleanup', { itemIds: [] });
      const archiveId = change.article?.id as number;
      await expect(knowledge.restoreFromArchive(archiveId)).rejects.toMatchObject({ rule: 'attachedFilesLeft' });
      await expect(knowledge.remove(archiveId, true)).rejects.toMatchObject({ rule: 'attachedFilesLeft' });
      left = [];
      expect(await knowledge.retryAttachedFiles(article.key)).toEqual([]);
      expect((await knowledge.getOpenWork()).leftFiles).toEqual([]);
      expect(await knowledge.restoreFromArchive(archiveId)).toMatchObject({ status: 'Draft', version: '0.1' });
    });
  });

  describe('a newer draft of a published article', () => {
    it('does not stop a supervisor from withdrawing it, also after the draft was returned (QA-2)', async () => {
      for (const isReturned of [false, true]) {
        const world = createWorld();
        const { id } = await publishedArticle(world);
        const { knowledge } = world.as('sue').services;
        await world.as('ben', 'agent').services.knowledge.updateDraft(id, { html: '<p>Unchecked change</p>' });
        if (isReturned) {
          await knowledge.reject(id, 'Not correct');
        }
        const article = await knowledge.find(String(id));
        expect(article.status).toBe(isReturned ? 'Draft' : 'In Review');
        expect(await knowledge.getActions(article)).toMatchObject({ withdraw: true });
        expect((await world.as('ana', 'agent').services.knowledge.getActions(article)).withdraw).toBe(false);
        expect(await knowledge.withdraw(id)).toMatchObject({ isStillVisible: false, article: { status: 'Withdrawn', isArchived: true } });
        expect((await world.as('rita').services.knowledge.query({})).items).toEqual([]);
      }
    });

    it('offers no withdrawal of a draft that nobody can read yet', async () => {
      const world = createWorld();
      const draft = await world.as('ana', 'agent').services.knowledge.createDraft(input);
      const { knowledge } = world.as('sue').services;
      expect((await knowledge.getActions(draft)).withdraw).toBe(false);
      await expect(knowledge.withdraw(draft.id)).rejects.toMatchObject({ rule: 'transition' });
    });
  });

  describe('the summary (AUT-2)', () => {
    const OLD = '<p>Hold the red button.</p>';
    const NEW = '<p>Never touch the red button.</p>';
    const seenBy = async (world: ReturnType<typeof createWorld>, id: number): Promise<string> =>
      (await world.as('rita').services.knowledge.getContent(id)).article.summary;

    it('follows the text when the app made it, whatever the form sends', async () => {
      const world = createWorld();
      const { knowledge } = world.as('sue').services;
      const { id, summary } = await publishedArticle(world, { html: OLD, summary: undefined });
      expect(summary).toBe('Hold the red button.');
      // The old summary comes back unchanged from a form that was opened before.
      await knowledge.updateDraft(id, { html: NEW, summary });
      await knowledge.publish(id);
      expect(await seenBy(world, id)).toBe('Never touch the red button.');
      await knowledge.updateDraft(id, { html: OLD });
      await knowledge.publish(id);
      expect(await seenBy(world, id)).toBe('Hold the red button.');
    });

    it('stays when the author wrote it', async () => {
      const world = createWorld();
      const { id } = await publishedArticle(world, { html: OLD, summary: 'About the scanner' });
      const { knowledge } = world.as('sue').services;
      await knowledge.updateDraft(id, { html: NEW, summary: 'About the scanner' });
      await knowledge.publish(id);
      expect(await seenBy(world, id)).toBe('About the scanner');
      await knowledge.updateDraft(id, { summary: 'Another one' });
      await knowledge.publish(id);
      expect(await seenBy(world, id)).toBe('Another one');
    });

    it('is written again for a new Word document at its publication', async () => {
      const world = createWorld();
      const { id } = await publishedArticle(world, { html: OLD, summary: undefined });
      const updated = await world.as('sue').services.knowledge.updateDraft(id, { document: word('New.docx') });
      expect(updated.summary).toBe('');
    });
  });

  it('publishes a selection and names each failure (KB-7)', async () => {
    const world = createWorld();
    const ana = world.as('ana', 'agent').services.knowledge;
    const sue = world.as('sue');
    const ids: number[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push((await ana.createDraft({ ...input, title: `Article ${i}` })).id);
    }
    await sue.services.knowledge.publish(ids[3]);
    await sue.services.knowledge.remove(ids[7], false);
    const result = await sue.services.knowledge.publishSelected(ids);
    expect(result.succeeded).toHaveLength(10);
    expect(result.failed.map(item => [item.id, item.code])).toEqual([[ids[3], 'rule'], [ids[7], 'not_found']]);
  });

  it('restores an old version as a draft that needs approval (KB-8)', async () => {
    const world = createWorld();
    const { id } = await publishedArticle(world);
    const { knowledge } = world.as('sue').services;
    await knowledge.updateDraft(id, { html: '<p>Second text</p>' });
    await knowledge.publish(id);
    expect((await knowledge.listVersions(id)).filter(version => version.isPublished).map(version => version.version)).toEqual(['2.0', '1.0']);
    expect(await knowledge.restoreVersion(id, '1.0')).toMatchObject({ status: 'Draft', version: '2.1' });
    expect((await world.as('rita').services.knowledge.getContent(id)).html).toContain('Second text');
    await expect(world.as('ana', 'agent').services.knowledge.restoreVersion(id, '1.0')).rejects.toMatchObject({ rule: 'role' });
  });

  it('starts an article from a ticket without notes and replies, and marks the ticket (NOT-4)', async () => {
    const world = createWorld();
    const { ticket } = await world.as('rita').services.tickets.create({
      title: 'VPN down', descriptionHtml: '<p>Please call rita@contoso.com</p>', priority: 'Low', type: 'Request', channel: 'Portal', categoryId: NETWORK, subCategoryId: VPN
    });
    const ben = world.as('ben', 'agent').services;
    await ben.tickets.addNote(ticket.id, { html: '<p>ZEBRA-7</p>' });
    const start = await ben.knowledge.draftFromTicket(ticket.id);
    expect(start.input).toMatchObject({ title: 'VPN down', categoryId: NETWORK, subCategoryId: VPN, sourceTicketId: ticket.id });
    expect(start.input.html).not.toContain('ZEBRA-7');
    expect(await ben.knowledge.findPersonalData(start.input.html ?? '', ticket.id)).toEqual(['rita@contoso.com']);
    const article = await ben.knowledge.createDraft(start.input);
    expect(article).toMatchObject({ status: 'Draft', sourceTicketId: ticket.id });
    expect((await ben.tickets.getDetail(ticket.id)).ticket.knowledgeDraft).toBe('Yes');
    await expect(world.as('rita').services.knowledge.draftFromTicket(ticket.id)).rejects.toMatchObject({ rule: 'role' });
  });

  it('removes scripts before anything is stored', async () => {
    const world = createWorld();
    const { knowledge } = world.as('ana', 'agent').services;
    const { id } = await knowledge.createDraft({ ...input, html: '<p onclick="x()">Text<script>alert(1)</script></p>' });
    expect(world.db.tables.articles.find(article => article.id === id)?.html).toBe('<p>Text</p>');
  });
});
