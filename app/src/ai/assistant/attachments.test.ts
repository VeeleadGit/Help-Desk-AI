import type { AskRequest, PrepareRequest } from '../contract';
import { FILE_LIMITS } from '../attachments';
import { createAiWorld, type IAiWorld } from '../testing/aiWorld';
import type { AssistantController } from './AssistantController';

const LOG = 'started\nVPN client error 809: connection failed\n';
const log = (name = 'client.log', text = LOG): File => new File([text], name, { type: '' });

beforeAll(() => {
  // jsdom draws nothing: a picture is "drawn" as a small JPEG.
  Object.assign(globalThis, { createImageBitmap: () => Promise.resolve({ width: 4000, height: 1000, close: () => undefined }) });
  Object.assign(URL, { createObjectURL: () => 'blob:picture', revokeObjectURL: jest.fn() });
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as never);
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function draw(this: HTMLCanvasElement, done) {
    done(new Blob([`${this.width}x${this.height}`], { type: 'image/jpeg' }));
  });
});
beforeEach(() => sessionStorage.clear());

async function start(contract = '2.0'): Promise<{ world: IAiWorld; assistant: AssistantController }> {
  const world = createAiWorld({ connected: 'everyone' });
  (world.db.tables.aiConnection.connection as { code: { contract: string } }).code.contract = contract;
  const { assistant } = world.as('rita').parts.ai;
  await assistant.start();
  await assistant.confirmNotice();
  return { world, assistant };
}
const lastBody = (world: IAiWorld, wanted: string): unknown => world.backend.requests.filter(({ path }) => path === wanted).pop()?.body;
const sent = (world: IAiWorld): PrepareRequest => lastBody(world, '/api/prepare') as PrepareRequest;

describe('files with a question', () => {
  it('sends them once, and shows what was read', async () => {
    const { world, assistant } = await start();
    expect(assistant.getState().canAttach).toBe(true);
    expect(await assistant.addFiles([log()])).toEqual([]);
    assistant.setText('My VPN fails');
    await assistant.ask();
    expect(sent(world).attachments).toEqual([{ name: 'client.log', media_type: 'text/plain', data: btoa(LOG) }]);
    // The files go to Azure once; the answer is made from the text about them.
    expect(lastBody(world, '/api/ask') as AskRequest).toMatchObject({ attachment_summary: 'client.log: "VPN client error 809: connection failed"' });
    expect(lastBody(world, '/api/ask')).not.toHaveProperty('attachments');
    const { files, turns } = assistant.getState();
    expect(files).toEqual([]);
    expect(turns[0].files).toHaveLength(1);
    expect(turns[0].result).toMatchObject({ kind: 'answer', response: { attachment_summary: 'client.log: "VPN client error 809: connection failed"' } });

    await assistant.ask('And now?');
    expect(sent(world)).not.toHaveProperty('attachments');
    expect(sent(world).conversation_history[0].question).toContain('error 809');
  });

  it('makes a picture smaller', async () => {
    const { assistant } = await start();
    await assistant.addFiles([new File(['x'], 'screen.png', { type: 'image/png' })]);
    expect(assistant.getState().files[0]).toMatchObject({ name: 'screen.jpg', mediaType: 'image/jpeg', previewUrl: 'blob:picture' });
    expect(assistant.getState().files[0].content.size).toBe('2000x500'.length);
  });

  it('refuses other types, empty files and a fourth file, and keeps the rest', async () => {
    const { assistant } = await start();
    const refused = await assistant.addFiles([log('a.log'), new File(['x'], 'tool.exe'), log('empty.txt', ''), log('b.log'), log('c.log'), log('d.log')]);
    expect(refused.map(({ fileName, problem }) => [fileName, problem])).toEqual([['tool.exe', 'type'], ['empty.txt', 'unreadable'], ['d.log', 'count']]);
    expect(assistant.getState().files.map(file => file.name)).toEqual(['a.log', 'b.log', 'c.log']);
    assistant.removeFile(assistant.getState().files[0].id);
    expect(assistant.getState().files).toHaveLength(FILE_LIMITS.maxFiles - 1);
  });

  it('a suggested question leaves files in the box alone', async () => {
    const { world, assistant } = await start();
    await assistant.addFiles([log()]);
    await assistant.ask('Suggested question about VPN');
    expect(sent(world)).not.toHaveProperty('attachments');
    expect(assistant.getState().files).toHaveLength(1);
  });

  it('gives them back after "Cancel", and sends them again after a failure', async () => {
    const { world, assistant } = await start();
    await assistant.addFiles([log()]);
    world.backend.failNext({ status: 503, body: { code: 'model_busy' } });
    assistant.setText('My VPN fails');
    await assistant.ask();
    await assistant.retry(assistant.getState().turns[0].id);
    expect(sent(world).attachments).toHaveLength(1);

    await assistant.addFiles([log('second.log')]);
    world.backend.hangNext();
    assistant.setText('Again');
    const asking = assistant.ask();
    await new Promise(resolve => setTimeout(resolve, 50));
    assistant.cancel();
    await asking;
    expect(assistant.getState()).toMatchObject({ text: 'Again', files: [{ name: 'second.log' }] });
  });

  it('hands them to the ticket with what was read, and forgets them with the conversation', async () => {
    const { assistant } = await start();
    await assistant.addFiles([log()]);
    assistant.setText('My VPN fails');
    await assistant.ask();
    expect(assistant.getTicketFiles().map(file => file.fileName)).toEqual(['client.log']);
    const draft = await assistant.createTicketDraft({ questions: 'Questions:', sources: 'Sources:', files: 'In the files:' });
    expect(draft?.descriptionHtml).toContain('<p>In the files:</p><ul><li>client.log: &quot;VPN client error 809');
    assistant.newConversation();
    expect(assistant.getTicketFiles()).toEqual([]);
  });

  it('is not offered with an older backend, which is not used at all', async () => {
    const { assistant } = await start('1.0');
    expect(assistant.getState()).toMatchObject({ canAttach: false, access: { mode: 'search', reason: 'invalid' } });
  });
});
