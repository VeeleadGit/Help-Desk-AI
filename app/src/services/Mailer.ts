import type { IEmailEntry, ITicket, RequesterNews, Role } from '../domain';
import { format, serviceStrings } from '../loc';
import { product } from '../product';
import { type INotificationRow, sameEmail } from '../rules';
import { type IMailContent, type MailedTicket, mailHtml, mailText, ticketCard, ticketLink } from './mailTemplate';
import { logProblem, type ServiceContext } from './ServiceContext';

/** One e-mail to one person. `html` is what is sent, `text` says the same without a layout. */
export interface IMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
/** The host sends it through Microsoft Graph, from the mailbox of the signed-in person. */
export type SendMail = (mail: IMail) => Promise<void>;

export type { MailedTicket } from './mailTemplate';

/** At most this many people get an e-mail for one event. */
const MAX_RECIPIENTS = 20;
/** Exchange refuses more than four calls at the same time for one mailbox. */
const SENDS_AT_ONCE = 3;
/** A failed e-mail is tried again this often and this long: later the news is old. */
const MAX_ATTEMPTS = 3;
const RETRY_HOURS = 24;

function compose(content: IMailContent, subject: string): Omit<IMail, 'to'> {
  // A subject is one line.
  return { subject: subject.replace(/\s+/g, ' ').slice(0, 250), text: mailText(content), html: mailHtml(content) };
}

/**
 * E-mail next to the messages of the bell. The work of the user is saved already, so a failure is only written to the
 * console. Nothing is sent when the host cannot send or the administrator switched e-mail off.
 */
export class Mailer {
  public constructor(private readonly _context: ServiceContext, private readonly _send?: SendMail) {}

  public get isAvailable(): boolean {
    return !!this._send;
  }

  /** The same messages that the bell of the staff shows. */
  public async toStaff(rows: readonly INotificationRow[]): Promise<void> {
    await this._safely('E-mail to staff', async send => {
      const actor = await this._context.getActor();
      const { pageUrl } = await this._context.getSite();
      const helpdesk = await this._helpdeskName();
      const tickets = new Map<number, Promise<ITicket | undefined>>();
      const mails = new Map<string, IMail>();
      for (const row of rows) {
        const role: Role = 'role' in row.recipient ? row.recipient.role : 'agent';
        const people = 'person' in row.recipient ? [row.recipient.person] : await this._context.data.identity.listRoleMembers(role).catch(error => {
          // The other people still get their e-mail.
          logProblem('Read role members', error);
          return [];
        });
        const { ticketId } = row;
        if (ticketId && !tickets.has(ticketId)) {
          // Without the ticket the e-mail still says what happened and opens it.
          tickets.set(ticketId, this._context.data.tickets.get(ticketId).catch(() => undefined));
        }
        const ticket = ticketId ? await tickets.get(ticketId) : undefined;
        const [headline, ...more] = row.message.split('\n');
        const mail = compose({
          helpdesk, headline, text: more.join(' ').trim() || undefined, ticket: ticket && ticketCard(ticket, true),
          button: ticketId
            ? { text: format(serviceStrings.mailOpenTicket, ticket?.number ?? `HD-${ticketId}`), link: ticketLink(pageUrl, role, ticketId) }
            : { text: serviceStrings.mailOpenHelpdesk, link: pageUrl }
        }, ticket && headline.indexOf(ticket.number) >= 0 ? `${headline.replace(/\.$/, '')}: ${ticket.title}` : headline);
        for (const person of people) {
          const to = person.email;
          // Nobody gets a role message about the own action.
          if (to && !('role' in row.recipient && sameEmail(to, actor.email))) {
            mails.set(`${to.toLowerCase()}|${row.event}|${ticketId ?? row.articleId ?? ''}`, { to, ...mail });
          }
        }
      }
      const queue = Array.from(mails.values()).slice(0, MAX_RECIPIENTS);
      const failures: unknown[] = [];
      while (queue.length > 0) {
        // One address that fails must not stop the others.
        await Promise.all(queue.splice(0, SENDS_AT_ONCE).map(mail => send(mail).catch(error => failures.push(error))));
      }
      if (failures.length > 0) {
        throw failures[0];
      }
    });
  }

  /** `retried`: the row of an e-mail that failed before. */
  public async toRequester(ticket: MailedTicket, news: RequesterNews, retried?: IEmailEntry): Promise<void> {
    await this._safely('E-mail to requester', async send => {
      const [actor, settings, { pageUrl }] = await Promise.all([
        this._context.getActor(), this._context.getSetting('notification_rules'), this._context.getSite()
      ]);
      const { email, name } = ticket.requester;
      // A confirmation also goes to the person who just created the ticket; other news do not.
      if (!email || (news !== 'created' && sameEmail(email, actor.email))) {
        return;
      }
      if (news !== 'created' && !settings.rules[news === 'reply' ? 'Reply' : news].active) {
        return;
      }
      const [subject, text] = {
        created: [serviceStrings.mailCreated, serviceStrings.mailCreatedText],
        reply: [serviceStrings.mailReply, serviceStrings.mailReplyText],
        Assigned: [serviceStrings.mailAssigned, serviceStrings.mailAssignedText],
        'In Progress': [serviceStrings.mailInProgress, serviceStrings.mailInProgressText],
        'Pending Info': [serviceStrings.mailPending, serviceStrings.mailPendingText],
        Resolved: [serviceStrings.mailResolved, serviceStrings.mailResolvedText],
        Closed: [serviceStrings.mailClosed, serviceStrings.mailClosedText]
      }[news];
      const headline = format(subject, ticket.number);
      const mail = compose({
        helpdesk: await this._helpdeskName(), greeting: format(serviceStrings.mailGreeting, name), headline, text, ticket: ticketCard(ticket, false),
        button: { text: format(serviceStrings.mailOpenTicket, ticket.number), link: ticketLink(pageUrl, 'requester', ticket.id) }
      }, `${headline}: ${ticket.title}`);
      const { emailLog } = this._context.data;
      // The flag comes first, so that an e-mail that fails is found again. Without the list the e-mail still goes out.
      const row = retried?.id ?? await emailLog.add({ ticketId: ticket.id, event: news, recipientEmail: email }).catch(error => {
        logProblem('Write e-mail flag', error);
        return undefined;
      });
      const attempts = (retried?.attempts ?? 0) + 1;
      const flag = async (isSent: boolean, failReason?: string): Promise<void> => {
        if (row !== undefined) {
          await emailLog.update(row, { isSent, attempts, failReason }).catch(error => logProblem('Write e-mail flag', error));
        }
      };
      try {
        await send({ to: email, ...mail });
      } catch (error) {
        await flag(false, error instanceof Error ? error.message.slice(0, 500) : String(error));
        throw error;
      }
      await flag(true);
    });
  }

  /** E-mails of this person that failed, for example before the administrator had approved the permission. Returns how many were tried. */
  public async retry(): Promise<number> {
    if (!this._send || !(await this._context.getSetting('notification_rules')).sendEmail) {
      return 0;
    }
    const { emailLog, tickets } = this._context.data;
    const from = new Date(this._context.now().getTime() - RETRY_HOURS * 3600000).toISOString();
    // One attempt can still be running in this browser: it has no count yet.
    const rows = (await emailLog.listUnsent(from)).filter(row => row.attempts > 0 && row.attempts < MAX_ATTEMPTS);
    for (const row of rows) {
      await this.toRequester(await tickets.get(row.ticketId), row.event, row);
    }
    return rows.length;
  }

  /** For the settings screen. Fails loudly, so that a missing permission is seen. */
  public async sendTest(): Promise<string> {
    if (!this._send) {
      throw new Error('This host cannot send e-mail.');
    }
    const [{ person }, { pageUrl }] = await Promise.all([this._context.getUser(), this._context.getSite()]);
    await this._send({
      to: person.email,
      ...compose({
        helpdesk: await this._helpdeskName(), greeting: format(serviceStrings.mailGreeting, person.name), headline: serviceStrings.mailTestSubject, text: serviceStrings.mailTestText,
        button: { text: serviceStrings.mailOpenHelpdesk, link: pageUrl }
      }, serviceStrings.mailTestSubject)
    });
    return person.email;
  }

  private async _helpdeskName(): Promise<string> {
    return (await this._context.getSetting('branding')).productTitle || product.name;
  }

  private async _safely(where: string, work: (send: SendMail) => Promise<void>): Promise<void> {
    try {
      const send = this._send;
      if (send && (await this._context.getSetting('notification_rules')).sendEmail) {
        await work(send);
      }
    } catch (error) {
      logProblem(where, error);
    }
  }
}
