import { AGENT, REQUESTER, World } from './testing/world';

describe('Knowledge sources on SharePoint', () => {
  const file = (Path: string, changes: Record<string, string> = {}): Record<string, string> => ({ Title: 'VPN guide', Path, Size: '2000', LastModifiedTime: '2026-11-01T09:00:00Z', ...changes });

  it('searches only the chosen libraries and the file types that it can read', async () => {
    const world = new World();
    await world.setUp();
    const { sites } = world.as(REQUESTER).data;
    const origin = new URL(world.as(REQUESTER).site.url).origin;
    const library = { siteUrl: `${origin}/sites/it`, libraryUrl: `${origin}/sites/it/Guides` };
    world.server.searchFiles = [
      file(`${origin}/sites/it/Guides/VPN on a phone.html`, { Title: '' }), file(`${origin}/sites/it/Guides old/VPN.html`), file('https://other.example/sites/it/Guides/VPN.html'),
      file(`${origin}/sites/it/Guides/large.docx`, { Size: '99000000' })
    ];
    expect(await sites.searchDocuments('My VPN" OR path:"x', [library], 5)).toEqual([
      { title: 'VPN on a phone', url: `${origin}/sites/it/Guides/VPN%20on%20a%20phone.html`, siteUrl: library.siteUrl, modifiedAt: '2026-11-01T09:00:00.000Z' }
    ]);
    const [query] = world.server.searches;
    expect(query).toContain(`path:"${origin}/sites/it/Guides"`);
    expect(query).toContain('FileExtension:docx');
    // A question cannot add an operator to the query.
    expect(query).not.toContain('path:"x');
  });

  it('asks SharePoint nothing without a library or without a word', async () => {
    const world = new World();
    await world.setUp();
    const { sites } = world.as(REQUESTER).data;
    const site = `${new URL(world.as(REQUESTER).site.url).origin}/sites/it`;
    const place = { siteUrl: site, libraryUrl: `${site}/Guides` };
    expect(await sites.searchDocuments('VPN', [], 5)).toEqual([]);
    expect(await sites.searchDocuments('?!', [place], 5)).toEqual([]);
    expect(await sites.searchDocuments('VPN', [{ ...place, libraryUrl: `${site}/a"b` }], 5)).toEqual([]);
    expect(world.server.searches).toEqual([]);
  });

  it('reads a file with the rights of the person', async () => {
    const world = new World();
    await world.setUp();
    world.letStaffWriteKnowledge();
    const agent = world.as(AGENT);
    const draft = await agent.data.knowledge.create({ title: 'VPN', html: '<p>Restart it</p>', summary: '', tags: [] });
    const document = { title: 'VPN', url: draft.url, siteUrl: agent.site.url };
    expect(await agent.data.sites.readDocument(document)).toMatchObject({ kind: 'html', content: expect.stringContaining('Restart it') });
    await expect(world.as(REQUESTER).data.sites.readDocument(document)).rejects.toMatchObject({ code: 'not_found' });
  });
});
