import type { IEmailEntry, IsoDate, RequesterNews } from '../../domain';
import type { IEmailLogStore } from '../contracts';
import { defined, optional } from './columns';
import { guard } from './errors';
import { and, inRange, type IRow, ListReader } from './ListReader';
import { LIST } from './listNames';
import type { SharePointSite } from './SharePointSite';

interface IEmailRow extends IRow {
  TicketRef: number | null;
  EmailEvent: string | null;
  RecipientEmail: string | null;
  EmailSent: boolean | null;
  EmailSentDate: string | null;
  EmailAttempts: number | null;
  EmailError: string | null;
}
const AT_ONCE = 50;

export class SharePointEmailLogStore implements IEmailLogStore {
  private readonly _reader: ListReader<IEmailRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.emailLog, [
      'Id', 'TicketRef', 'EmailEvent', 'RecipientEmail', 'EmailSent', 'EmailSentDate', 'EmailAttempts', 'EmailError'
    ]);
  }

  public add({ ticketId, event, recipientEmail }: Pick<IEmailEntry, 'ticketId' | 'event' | 'recipientEmail'>): Promise<number> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.emailLog);
      const row = await items.add({
        Title: `HD-${ticketId}: ${event}`, TicketRef: ticketId, EmailEvent: event, RecipientEmail: recipientEmail, EmailSent: false, EmailAttempts: 0
      }) as IRow;
      return row.Id;
    });
  }

  public update(id: number, { isSent, attempts, failReason }: Pick<IEmailEntry, 'isSent' | 'attempts'> & { failReason?: string }): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.emailLog);
      await items.getById(id).update(defined({
        EmailSent: isSent, EmailAttempts: attempts, EmailSentDate: isSent ? new Date().toISOString() : undefined, EmailError: isSent ? null : failReason
      }));
    });
  }

  public listUnsent(from: IsoDate): Promise<IEmailEntry[]> {
    return guard(async () => {
      // Site owners would also see the rows of others, whose e-mails belong to another mailbox.
      const id = await this._site.getCurrentUserId();
      const { items } = await this._reader.page({ filter: and('EmailSent eq 0', inRange('Created', { from }), `AuthorId eq ${id}`) }, { pageSize: AT_ONCE });
      return items.map(row => ({
        id: row.Id, ticketId: row.TicketRef ?? 0, event: (row.EmailEvent ?? 'reply') as RequesterNews, recipientEmail: row.RecipientEmail ?? '',
        isSent: !!row.EmailSent, attempts: row.EmailAttempts ?? 0, sentAt: optional(row.EmailSentDate), failReason: optional(row.EmailError)
      }));
    });
  }
}
