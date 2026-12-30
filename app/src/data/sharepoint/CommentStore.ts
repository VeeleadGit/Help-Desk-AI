import type { IAttachment, IFileUpload, IPage, IPageRequest, IsoDate } from '../../domain';
import type { ICommentStore, INewComment, IStoredComment } from '../contracts';
import {
  addAttachment, defined, type IAttachmentRow, type IUserValue, optional, short, toAttachment, toKnownPerson, userColumns
} from './columns';
import { guard } from './errors';
import { type IRow, ListReader } from './ListReader';
import { LIST } from './listNames';
import type { SharePointSite } from './SharePointSite';

interface ICommentRow extends IRow {
  TicketRef: number | null;
  CommentText: string | null;
  IsImportant: boolean | null;
  IsUrgent: boolean | null;
  CopiedFrom?: string | null;
  Created: string;
  Author: IUserValue;
  AttachmentFiles?: IAttachmentRow[];
}

/** Public replies or internal notes: two lists with their own permissions and the same columns. */
export class SharePointCommentStore implements ICommentStore {
  private readonly _reader: ListReader<ICommentRow>;

  public constructor(private readonly _site: SharePointSite, private readonly _list: typeof LIST.comments | typeof LIST.notes) {
    this._reader = new ListReader(_site, _list, [
      'Id', 'TicketRef', 'CommentText', 'IsImportant', 'IsUrgent', 'Created', ...userColumns('Author'),
      'AttachmentFiles/FileName', 'AttachmentFiles/ServerRelativeUrl', ...(_list === LIST.notes ? ['CopiedFrom'] : [])
    ], ['Author', 'AttachmentFiles']);
  }

  public listByTicket(ticketId: number): Promise<IStoredComment[]> {
    return guard(async () => (await this._reader.all({ filter: `TicketRef eq ${ticketId}` })).reverse().map(row => this._toComment(row)));
  }

  /** Reads backwards by ID and stops at the date: this needs no index and stays fast in a large list. */
  public listRecent(from: IsoDate, request: IPageRequest = {}): Promise<IPage<IStoredComment>> {
    return guard(async () => {
      const page = await this._reader.page({}, request);
      const start = Date.parse(from);
      const recent = page.items.filter(row => Date.parse(row.Created) >= start);
      return { items: recent.map(row => this._toComment(row)), nextCursor: recent.length < page.items.length ? undefined : page.nextCursor };
    });
  }

  public add(comment: INewComment): Promise<IStoredComment> {
    return guard(async () => {
      const list = await this._site.getList(this._list);
      const me = await this._site.getCurrentUserId();
      const row = await list.items.add(defined({
        Title: `HD-${comment.ticketId}`,
        TicketLookupId: comment.ticketId,
        TicketRef: comment.ticketId,
        CommentText: comment.html,
        IsImportant: !!comment.isImportant,
        IsUrgent: !!comment.isUrgent,
        ...(this._list === LIST.notes
          ? { CopiedFrom: comment.copiedFrom && short(comment.copiedFrom) }
          // For reports made outside the app. The app itself shows "Created By" and "Created", which nobody can change.
          : { CommentById: me, CommentDate: new Date().toISOString(), CommentType: 'Reply' })
      })) as IRow;
      return this._toComment(await this._reader.byId(row.Id));
    });
  }

  public setFlags(commentId: number, flags: { isImportant?: boolean; isUrgent?: boolean }): Promise<IStoredComment> {
    return guard(async () => {
      const list = await this._site.getList(this._list);
      await list.items.getById(commentId).update(defined({ IsImportant: flags.isImportant, IsUrgent: flags.isUrgent }));
      return this._toComment(await this._reader.byId(commentId));
    });
  }

  public addAttachment(commentId: number, file: IFileUpload): Promise<IAttachment> {
    return guard(async () => addAttachment(this._site, (await this._site.getList(this._list)).items.getById(commentId), file));
  }

  private _toComment(row: ICommentRow): IStoredComment {
    return {
      id: row.Id,
      ticketId: row.TicketRef ?? 0,
      html: row.CommentText ?? '',
      at: row.Created,
      by: toKnownPerson(row.Author),
      isImportant: !!row.IsImportant,
      isUrgent: !!row.IsUrgent,
      copiedFrom: optional(row.CopiedFrom),
      attachments: (row.AttachmentFiles ?? []).map(file => toAttachment(this._site, file))
    };
  }
}
