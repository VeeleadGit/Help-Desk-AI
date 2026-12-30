import { type ITicketLink, TICKET_STATUSES } from '../../domain';
import type { ITicketLinkQuery, ITicketLinkStore } from '../contracts';
import { defined, etagOf, type IUserValue, optional, toChoice, toPerson, userColumns } from './columns';
import { guard } from './errors';
import { and, type IRow, isOneOf, ListReader } from './ListReader';
import { LIST } from './listNames';
import type { SharePointSite } from './SharePointSite';

interface ILinkRow extends IRow {
  PrimaryTicketId: number;
  LinkedTicketId: number | null;
  Kind: string;
  ExpectedPerson: IUserValue | null;
  LinkedAt: string;
  CopiedUntil: string | null;
  MirroredStatus: string | null;
  IsOpen: boolean;
}

const IDS_PER_REQUEST = 40;

export class SharePointTicketLinkStore implements ITicketLinkStore {
  private readonly _reader: ListReader<ILinkRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.links, [
      'Id', 'PrimaryTicketId', 'LinkedTicketId', 'Kind', 'LinkedAt', 'CopiedUntil', 'MirroredStatus', 'IsOpen', ...userColumns('ExpectedPerson')
    ], ['ExpectedPerson']);
  }

  public query(query: ITicketLinkQuery): Promise<ITicketLink[]> {
    return guard(async () => {
      const open = query.isOpen === undefined ? undefined : `IsOpen eq ${query.isOpen ? 1 : 0}`;
      const filters = chunks(query.primaryIds).flatMap(primary => chunks(query.linkedIds).map(linked => and(
        primary && isOneOf('PrimaryTicketId', primary), linked && isOneOf('LinkedTicketId', linked), open
      )));
      const rows = (await Promise.all(filters.map(filter => this._reader.all({ filter })))).flat();
      return rows.sort((a, b) => a.Id - b.Id).map(toLink);
    });
  }

  public add(link: Omit<ITicketLink, 'id' | 'etag'>): Promise<ITicketLink> {
    return guard(async () => {
      const list = await this._site.getList(LIST.links);
      const row = await list.items.add({ Title: `HD-${link.primaryTicketId}`, ...(await this._columns(link)) }) as IRow;
      return toLink(await this._reader.byId(row.Id));
    });
  }

  public update(id: number, fields: Partial<Omit<ITicketLink, 'id' | 'etag'>>, etag: string): Promise<ITicketLink> {
    return guard(async () => {
      const list = await this._site.getList(LIST.links);
      await list.items.getById(id).update(await this._columns(fields), etag);
      return toLink(await this._reader.byId(id));
    });
  }

  private async _columns(fields: Partial<ITicketLink>): Promise<Record<string, unknown>> {
    return defined({
      PrimaryTicketId: fields.primaryTicketId,
      LinkedTicketId: fields.linkedTicketId,
      Kind: fields.kind,
      ExpectedPersonId: fields.expectedPerson && (await this._site.users.idOf(fields.expectedPerson)),
      LinkedAt: fields.linkedAt,
      CopiedUntil: fields.copiedUntil,
      MirroredStatus: fields.mirroredStatus,
      IsOpen: fields.isOpen
    });
  }
}

/** One `undefined` for "no condition", so that the caller still makes one request. An empty list finds nothing. */
function chunks(ids: number[] | undefined): (number[] | undefined)[] {
  if (!ids) {
    return [undefined];
  }
  const result: number[][] = [];
  for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) {
    result.push(ids.slice(start, start + IDS_PER_REQUEST));
  }
  return result;
}

function toLink(row: ILinkRow): ITicketLink {
  return {
    id: row.Id,
    etag: etagOf(row),
    primaryTicketId: row.PrimaryTicketId,
    linkedTicketId: row.LinkedTicketId || undefined,
    kind: row.Kind === 'raisedFor' ? 'raisedFor' : 'merge',
    expectedPerson: toPerson(row.ExpectedPerson),
    linkedAt: row.LinkedAt,
    copiedUntil: optional(row.CopiedUntil),
    mirroredStatus: toChoice(row.MirroredStatus, TICKET_STATUSES, 'New'),
    isOpen: !!row.IsOpen
  };
}
