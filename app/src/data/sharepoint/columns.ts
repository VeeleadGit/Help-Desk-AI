import { AppError, type IAttachment, type IFileUpload, type IPerson } from '../../domain';
import type { IItem } from '@pnp/sp/items';
import { hasCode } from './errors';
import type { SharePointSite } from './SharePointSite';

/** A person column after `$expand`. */
export interface IUserValue {
  Id: number;
  Title?: string;
  EMail?: string;
}

export interface IAttachmentRow {
  FileName: string;
  ServerRelativeUrl: string;
}

export const userColumns = (...names: string[]): string[] =>
  names.reduce<string[]>((all, name) => [...all, `${name}/Id`, `${name}/Title`, `${name}/EMail`], []);

export function toPerson(value: IUserValue | null | undefined): IPerson | undefined {
  return value?.Id ? { id: value.Id, name: value.Title ?? value.EMail ?? '', email: value.EMail ?? '' } : undefined;
}

/** For columns that SharePoint always fills. */
export function toKnownPerson(value: IUserValue | null | undefined): IPerson {
  return toPerson(value) ?? { id: 0, name: '', email: '' };
}

/** Requesters can write any text into the choice columns of their own ticket, so unknown values become the default. */
export function toChoice<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.indexOf(value as T) >= 0 ? (value as T) : fallback;
}

export function optional<T>(value: T | null | undefined): T | undefined {
  return value === null || value === undefined || (value as unknown) === '' ? undefined : value;
}

/** Leaves `undefined` out: SharePoint must not touch those columns. `null` empties a column. */
export function defined(values: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  Object.keys(values).forEach(key => {
    if (values[key] !== undefined) {
      result[key] = values[key];
    }
  });
  return result;
}

/** A text column with one line takes 255 characters. */
export function short(value: string): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > 255 ? `${line.slice(0, 254)}…` : line;
}

export function etagOf(row: object): string {
  return (row as Record<string, string | undefined>)['odata.etag'] ?? '';
}

/** Names that SharePoint accepts in every library and list. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/["*:<>?/\\|#%~&{}\u0000-\u001f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '');
  const dot = clean.lastIndexOf('.');
  const ending = dot > 0 ? clean.slice(dot) : '';
  return `${clean.slice(0, 120 - ending.length).slice(0, dot > 0 ? dot : undefined) || 'file'}${ending}`;
}

export function toAttachment(site: SharePointSite, row: IAttachmentRow): IAttachment {
  return { fileName: row.FileName, url: site.toUrl(row.ServerRelativeUrl) };
}

export async function readAttachments(site: SharePointSite, item: IItem): Promise<IAttachment[]> {
  const rows = await item.attachmentFiles.select('FileName', 'ServerRelativeUrl')() as unknown as IAttachmentRow[];
  return rows.map(row => toAttachment(site, row));
}

export async function addAttachment(site: SharePointSite, item: IItem, file: IFileUpload): Promise<IAttachment> {
  const name = safeFileName(file.fileName);
  try {
    const { data } = await item.attachmentFiles.add(name, file.content as unknown as string);
    const row = data as unknown as IAttachmentRow;
    return { ...toAttachment(site, row), sizeInBytes: file.content.size };
  } catch (error) {
    // SharePoint reports a used name in several ways, so the list of files decides.
    if (!hasCode(error, 'access_denied') && !hasCode(error, 'offline') && !hasCode(error, 'throttled')) {
      const names = await readAttachments(site, item).catch(() => []);
      if (names.some(existing => existing.fileName.toLowerCase() === name.toLowerCase())) {
        throw new AppError('conflict', 'A file with this name exists.');
      }
    }
    throw error;
  }
}
