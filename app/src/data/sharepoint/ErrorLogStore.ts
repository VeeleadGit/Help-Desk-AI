import type { ErrorCode, IErrorEntry, INewErrorEntry, IPage, IPageRequest, IsoDate } from '../../domain';
import type { IErrorLogStore } from '../contracts';
import { addAttachment, defined, type IAttachmentRow, type IUserValue, short, toAttachment, toKnownPerson, userColumns } from './columns';
import { guard } from './errors';
import { type IRow, ListReader } from './ListReader';
import { LIST } from './listNames';
import type { SharePointSite } from './SharePointSite';

interface IErrorRow extends IRow {
  ErrorCode: string | null;
  ErrorMessage: string | null;
  AppPage: string | null;
  Reference: string | null;
  AppVersion: string | null;
  Browser: string | null;
  Created: string;
  Author: IUserValue;
  AttachmentFiles?: IAttachmentRow[];
}

/** Faults of the app with a picture of the screen. The list shows everybody only their own rows; site owners see all. */
export class SharePointErrorLogStore implements IErrorLogStore {
  private readonly _reader: ListReader<IErrorRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.errorLog, [
      'Id', 'ErrorCode', 'ErrorMessage', 'AppPage', 'Reference', 'AppVersion', 'Browser', 'Created', ...userColumns('Author'),
      'AttachmentFiles/FileName', 'AttachmentFiles/ServerRelativeUrl'
    ], ['Author', 'AttachmentFiles']);
  }

  public add(entry: INewErrorEntry, screenshot?: Blob): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.errorLog);
      const row = await items.add(defined({
        Title: short(`${entry.code}: ${entry.page}`), ErrorCode: entry.code, ErrorMessage: entry.message, AppPage: short(entry.page),
        Reference: entry.reference && short(entry.reference), AppVersion: entry.appVersion, Browser: short(entry.browser)
      })) as IRow;
      if (screenshot) {
        await addAttachment(this._site, items.getById(row.Id), { fileName: 'screenshot.jpg', content: screenshot });
      }
    });
  }

  public query(request: IPageRequest): Promise<IPage<IErrorEntry>> {
    return guard(async () => {
      const page = await this._reader.page({}, request);
      return { ...page, items: page.items.map(row => this._toEntry(row)) };
    });
  }

  public removeBefore(date: IsoDate, most: number): Promise<number> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.errorLog);
      const old: { Id: number }[] = await items.select('Id').filter(`Created lt datetime'${new Date(date).toISOString()}'`).top(most)();
      for (const { Id } of old) {
        await items.getById(Id).delete();
      }
      return old.length;
    });
  }

  private _toEntry(row: IErrorRow): IErrorEntry {
    const file = (row.AttachmentFiles ?? [])[0];
    return {
      id: row.Id, at: row.Created, by: toKnownPerson(row.Author), code: (row.ErrorCode || 'unexpected') as ErrorCode, message: row.ErrorMessage ?? '',
      page: row.AppPage ?? '', reference: row.Reference || undefined, appVersion: row.AppVersion ?? '', browser: row.Browser ?? '',
      screenshotUrl: file && toAttachment(this._site, file).url
    };
  }
}
