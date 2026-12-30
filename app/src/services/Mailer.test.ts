import { defaultSettings } from '../rules';
import { createWorld, type ITestWorld } from '../testing/harness';
import { basicSeed, HARDWARE, NETWORK, people, VPN } from '../testing/seed';
import type { INewTicket } from '../domain';
import type { IMail } from './Mailer';

const input: INewTicket = {
  title: 'VPN down', descriptionHtml: '<p>Secret details</p>', priority: 'High', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal'
};
/** E-mail is sent after the action, without the user waiting for it. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 100));

describe('E-mail', () => {
  let sent: IMail[];
  let world: ITestWorld;
  beforeEach(() => {
    sent = [];
    world = createWorld(basicSeed(), { sendMail: async mail => { sent.push(mail); } });
  });

  it('confirms a new ticket to the requester and tells the agent, without the description', async () => {
    const { ticket } = await world.as('rita').services.tickets.create(input);
    await settle();
    expect(sent.map(mail => mail.to).sort()).toEqual([people.ben.email, people.rita.email].sort());
    expect(sent.find(mail => mail.to === people.rita.email)?.subject).toBe(`Your ticket ${ticket.number} has been received: VPN down`);
    expect(sent.some(mail => mail.text.includes('Secret details'))).toBe(false);
    expect(sent.find(mail => mail.to === people.rita.email)?.text).toContain(`/tickets/${ticket.id}`);
  });

  it('opens the ticket from its number, for each reader in the own role, and never reads a title as HTML', async () => {
    const { ticket } = await world.as('rita').services.tickets.create({ ...input, title: '<img src=x onerror=alert(1)> "VPN" & more' });
    await settle();
    const [agent, requester] = [people.ben, people.rita].map(person => sent.find(mail => mail.to === person.email)?.html ?? '');
    const target = (role: string): string => `?hdview=%2F${role}%2Ftickets%2F${ticket.id}#/${role}/tickets/${ticket.id}"`;
    expect(agent).toContain(target('agent'));
    expect(requester).toContain(target('requester'));
    const page = new DOMParser().parseFromString(agent, 'text/html');
    expect(page.querySelectorAll('img, script')).toHaveLength(0);
    const links = Array.from(page.querySelectorAll('a'));
    expect(links.map(link => link.textContent)).toEqual([ticket.number, `Open ticket ${ticket.number}`]);
    expect(page.body.textContent).toContain('<img src=x onerror=alert(1)> "VPN" & more');
    expect(page.body.textContent).toContain(people.rita.name);
  });

  it('tells the requester about a reply and a solution, never about an internal note', async () => {
    const { ticket } = await world.as('rita').services.tickets.create(input);
    await settle();
    sent.length = 0;
    await world.as('ben').services.tickets.addNote(ticket.id, { html: '<p>Internal only</p>' });
    await settle();
    expect(sent.filter(mail => mail.to === people.rita.email)).toEqual([]);
    await world.as('ben').services.tickets.reply(ticket.id, { html: '<p>Restart it</p>' });
    await world.as('ben').services.tickets.resolve(ticket.id, { resolutionHtml: '<p>Restarted</p>', createKnowledgeDraft: false });
    await settle();
    expect(sent.filter(mail => mail.to === people.rita.email).map(mail => mail.subject)).toEqual([
      `A new reply has been added to your ticket ${ticket.number}: VPN down`, `Your ticket ${ticket.number} has been resolved: VPN down`
    ]);
    expect(sent.some(mail => /Internal only|Restart it|Restarted/.test(mail.text))).toBe(false);
  });

  it('sends nothing when the administrator switched e-mail off', async () => {
    world.db.tables.settings.notification_rules = { ...defaultSettings().notification_rules, sendEmail: false };
    await world.as('rita').services.tickets.create({ ...input, categoryId: HARDWARE, subCategoryId: undefined });
    await settle();
    expect(sent).toEqual([]);
  });

  it('keeps a ticket action working when sending fails', async () => {
    const broken = createWorld(basicSeed(), { sendMail: () => Promise.reject(new Error('not approved')) });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(broken.as('rita').services.tickets.create(input)).resolves.toMatchObject({ failedFiles: [] });
    await settle();
    await expect(broken.as('rita').services.notifications.sendTestEmail()).rejects.toThrow('not approved');
    warn.mockRestore();
  });

  it('sends to a whole team in small groups, and one address that fails does not stop the others', async () => {
    let running = 0;
    let most = 0;
    const reached: string[] = [];
    world = createWorld(basicSeed(), {
      sendMail: async mail => {
        most = Math.max(most, ++running);
        await new Promise(resolve => setTimeout(resolve, 5));
        running--;
        if (mail.to === people.ana.email) {
          throw new Error('Address unknown');
        }
        reached.push(mail.to);
      }
    });
    const problem = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await world.as('rita').services.tickets.create({ ...input, categoryId: HARDWARE, subCategoryId: undefined });
    await settle();
    problem.mockRestore();
    expect(most).toBeLessThanOrEqual(4);
    expect(reached).toEqual(expect.arrayContaining([people.rita.email]));
    expect(reached.length).toBeGreaterThan(1);
  });

  it('writes a flag for every e-mail to the requester, also for each change of the status', async () => {
    const { ticket } = await world.as('rita').services.tickets.create(input);
    await settle();
    const ben = world.as('ben').services.tickets;
    await ben.changeStatus(ticket.id, 'InProgress');
    await ben.changeStatus(ticket.id, 'Pending');
    await settle();
    expect(world.db.tables.emailLog.map(row => [row.event, row.recipientEmail, row.isSent, row.attempts])).toEqual([
      ['created', people.rita.email, true, 1], ['In Progress', people.rita.email, true, 1], ['Pending Info', people.rita.email, true, 1]
    ]);
    expect(world.db.tables.emailLog.every(row => !!row.sentAt)).toBe(true);
  });

  it('keeps the flag of a failed e-mail and sends it again, once', async () => {
    let isApproved = false;
    const received: IMail[] = [];
    const late = createWorld(basicSeed(), { sendMail: async mail => {
      if (!isApproved) {
        throw new Error('not approved');
      }
      received.push(mail);
    } });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await late.as('rita').services.tickets.create(input);
    await settle();
    expect(late.db.tables.emailLog).toMatchObject([{ event: 'created', isSent: false, attempts: 1, failReason: 'not approved' }]);
    isApproved = true;
    // Only the person whose mailbox it is sends it.
    await expect(late.as('ben').services.notifications.retryEmails()).resolves.toBe(0);
    await expect(late.as('rita').services.notifications.retryEmails()).resolves.toBe(1);
    expect(late.db.tables.emailLog).toMatchObject([{ isSent: true, attempts: 2, failReason: undefined }]);
    await expect(late.as('rita').services.notifications.retryEmails()).resolves.toBe(0);
    expect(received.filter(mail => mail.to === people.rita.email)).toHaveLength(1);
    warn.mockRestore();
  });
});
