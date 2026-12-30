import type { IItems } from '@pnp/sp/items';
import { DEFAULT_PAGE_SIZE, type IPage, type IPageRequest, MAX_PAGE_SIZE } from '../../domain';
import { isThresholdError } from './errors';
import type { ListName } from './listNames';
import type { SharePointSite } from './SharePointSite';

export interface IRow {
  Id: number;
}

export interface IRowQuery<R> {
  /** OData filter. Put the condition that finds the fewest rows first, on an indexed column. */
  filter?: string;
  /** Check in the browser, for what SharePoint cannot filter (text columns with several lines, folders). */
  matches?: (row: R) => boolean;
}

export interface ISortOrder<R> {
  /** Only what `compare` and `matches` need: these columns are read for every matching row. */
  select: string[];
  expand?: string[];
  compare: (a: R, b: R) => number;
  /** Tells orders apart. */
  name: string;
}

/** SharePoint gives at most 5,000 rows per request. */
const REQUEST_ROWS = 5000;
/** Range of item IDs read at once in a large list. Below 5,000, the limit for the rows a query may touch. */
const WINDOW = 4000;
const PARALLEL_WINDOWS = 4;
/** Rows read at once when the browser has to check them. */
const CHECKED_ROWS = 500;
/** Longest list that is sorted by anything else than the ID. */
const SORT_LIMIT = 20000;
const IDS_PER_REQUEST = 40;
const REMEMBERED_ORDERS = 10;

interface IPortion<R> {
  rows: R[];
  isLast: boolean;
}

/**
 * Reads a list page by page and keeps working above 5,000 items.
 *
 * Normal case: one request with filter, newest first. In a large list SharePoint refuses a filter that would touch more
 * than 5,000 rows. The reader then goes through the list in ranges of item IDs: each range is small enough by itself,
 * whatever the rest of the filter is. A cursor names the last ID, so new items never shift a page.
 */
export class ListReader<R extends IRow> {
  /** Filters that SharePoint refused in this session: they start with ranges at once. */
  private readonly _refused = new Set<string>();
  private readonly _orders = new Map<string, number[]>();

  public constructor(
    private readonly _site: SharePointSite, private readonly _list: ListName,
    private readonly _select: string[], private readonly _expand: string[] = []
  ) {}

  public async page(query: IRowQuery<R>, request: IPageRequest = {}, descending: boolean = true): Promise<IPage<R>> {
    const size = pageSizeOf(request);
    const rows: R[] = [];
    let after = readCursor(request.cursor, 'id');
    for (;;) {
      // One row more than needed shows whether another page exists.
      const top = query.matches ? Math.max(size + 1, CHECKED_ROWS) : size + 1 - rows.length;
      const portion = await this._read(this._select, this._expand, query.filter, after, descending, top);
      rows.push(...(query.matches ? portion.rows.filter(query.matches) : portion.rows));
      if (rows.length > size) {
        return { items: rows.slice(0, size), nextCursor: `id:${rows[size - 1].Id}` };
      }
      if (portion.isLast) {
        return { items: rows };
      }
      after = portion.rows[portion.rows.length - 1].Id;
    }
  }

  /** Every matching row up to `limit`, newest first. */
  public async all(query: IRowQuery<R> = {}, limit: number = SORT_LIMIT): Promise<R[]> {
    return this._all(this._select, this._expand, query, limit);
  }

  /** `needs` names the columns that `matches` reads. */
  public async count(query: IRowQuery<R>, needs: { select: string[]; expand?: string[] } = { select: [] }): Promise<number> {
    return (await this._all(needs.select, needs.expand ?? [], query, Infinity)).length;
  }

  public async byId(id: number): Promise<R> {
    const list = await this._site.getList(this._list);
    return this._shape(list.items.getById(id), this._select, this._expand)() as unknown as Promise<R>;
  }

  /** Rows with these IDs, in this order. Missing ones are left out. */
  public async byIds(ids: number[], filter?: string): Promise<R[]> {
    const unique = ids.filter((id, index) => id > 0 && ids.indexOf(id) === index);
    const chunks: number[][] = [];
    for (let start = 0; start < unique.length; start += IDS_PER_REQUEST) {
      chunks.push(unique.slice(start, start + IDS_PER_REQUEST));
    }
    const found = await Promise.all(chunks.map(async chunk => {
      const items = await this._items(this._select, this._expand);
      return items.filter(and(chunk.map(id => `Id eq ${id}`).join(' or '), filter)).top(IDS_PER_REQUEST)() as unknown as Promise<R[]>;
    }));
    const byId = new Map(found.flat().map(row => [row.Id, row]));
    return unique.map(id => byId.get(id)).filter((row): row is R => !!row);
  }

  /**
   * A page in another order than the ID. SharePoint can sort a large list only by indexed columns and sorts choices by
   * letters, so the IDs are sorted here and kept for the next pages.
   */
  public async sortedPage(query: IRowQuery<R>, request: IPageRequest, order: ISortOrder<R>): Promise<IPage<R>> {
    const size = pageSizeOf(request);
    const key = `${order.name}|${query.filter ?? ''}`;
    const start = readCursor(request.cursor, 'pos') ?? 0;
    let ids = start > 0 ? this._orders.get(key) : undefined;
    if (!ids) {
      const rows = await this._all(order.select, order.expand ?? [], query, SORT_LIMIT);
      ids = rows.sort(order.compare).map(row => row.Id);
      this._orders.delete(key);
      this._orders.set(key, ids);
      if (this._orders.size > REMEMBERED_ORDERS) {
        this._orders.delete(this._orders.keys().next().value as string);
      }
    }
    const end = start + size;
    return { items: await this.byIds(ids.slice(start, end)), nextCursor: end < ids.length ? `pos:${end}` : undefined };
  }

  private async _all(select: string[], expand: string[], query: IRowQuery<R>, limit: number): Promise<R[]> {
    const rows: R[] = [];
    let after: number | undefined;
    for (;;) {
      const portion = await this._read(['Id', ...select], expand, query.filter, after, true, REQUEST_ROWS);
      rows.push(...(query.matches ? portion.rows.filter(query.matches) : portion.rows));
      if (portion.isLast || rows.length >= limit) {
        return rows.length > limit ? rows.slice(0, limit) : rows;
      }
      after = portion.rows[portion.rows.length - 1].Id;
    }
  }

  private async _read(
    select: string[], expand: string[], filter: string | undefined, after: number | undefined, descending: boolean, top: number
  ): Promise<IPortion<R>> {
    const key = filter ?? '';
    if (!this._refused.has(key)) {
      try {
        const bound = after === undefined ? undefined : descending ? `Id lt ${after}` : `Id gt ${after}`;
        const items = await this._items(select, expand);
        const condition = and(filter, bound);
        const rows = await (condition ? items.filter(condition) : items).orderBy('Id', !descending).top(Math.min(top, REQUEST_ROWS))();
        return { rows: rows as unknown as R[], isLast: rows.length < Math.min(top, REQUEST_ROWS) };
      } catch (error) {
        if (!isThresholdError(error)) {
          throw error;
        }
        this._refused.add(key);
      }
    }
    return this._readRanges(select, expand, filter, after, descending, Math.min(top, REQUEST_ROWS));
  }

  private async _readRanges(
    select: string[], expand: string[], filter: string | undefined, after: number | undefined, descending: boolean, top: number
  ): Promise<IPortion<R>> {
    const rows: R[] = [];
    const lastId = await this._lastId();
    // `from` is the next ID to look at.
    let from = after === undefined ? (descending ? lastId : 1) : descending ? after - 1 : after + 1;
    while (descending ? from >= 1 : from <= lastId) {
      const ranges: { low: number; high: number }[] = [];
      for (let i = 0; i < PARALLEL_WINDOWS && (descending ? from >= 1 : from <= lastId); i++) {
        ranges.push(descending ? { low: Math.max(1, from - WINDOW + 1), high: from } : { low: from, high: Math.min(lastId, from + WINDOW - 1) });
        from += descending ? -WINDOW : WINDOW;
      }
      const parts = await Promise.all(ranges.map(async ({ low, high }) => {
        const items = await this._items(select, expand);
        return items.filter(and(`Id ge ${low} and Id le ${high}`, filter)).orderBy('Id', !descending).top(top)() as unknown as Promise<R[]>;
      }));
      // Parts are in order, and a part cut at `top` fills the result, so nothing between two parts is lost.
      rows.push(...parts.flat());
      if (rows.length >= top) {
        return { rows: rows.slice(0, top), isLast: false };
      }
    }
    return { rows, isLast: true };
  }

  private async _lastId(): Promise<number> {
    const list = await this._site.getList(this._list);
    const rows = await list.items.select('Id').orderBy('Id', false).top(1)() as IRow[];
    return rows[0]?.Id ?? 0;
  }

  private async _items(select: string[], expand: string[]): Promise<IItems> {
    return this._shape((await this._site.getList(this._list)).items, select, expand);
  }

  private _shape<Q extends { select(...names: string[]): Q; expand(...names: string[]): Q }>(items: Q, select: string[], expand: string[]): Q {
    const shaped = items.select(...select);
    return expand.length > 0 ? shaped.expand(...expand) : shaped;
  }
}

function pageSizeOf(request: IPageRequest): number {
  return Math.min(MAX_PAGE_SIZE, Math.max(1, request.pageSize ?? DEFAULT_PAGE_SIZE));
}

/** A cursor of another kind or a damaged one starts again at the first page. */
function readCursor(cursor: string | undefined, kind: 'id' | 'pos'): number | undefined {
  const match = /^(id|pos):(\d+)$/.exec(cursor ?? '');
  return match && match[1] === kind ? Number(match[2]) : undefined;
}

// Filter texts ---------------------------------------------------------------------------------------------------------

export function and(...parts: (string | undefined)[]): string {
  return parts.filter((part): part is string => !!part).map(part => `(${part})`).join(' and ');
}

/** Compile-time check that a query has no filter that the store does not know. */
export function nothingLeft(_rest: { [name: string]: never }): void {
  // The type is the check.
}

export function anyOf(parts: string[]): string {
  return parts.join(' or ');
}

export function text(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function isOneOf(column: string, values: readonly (string | number)[]): string {
  return anyOf(values.map(value => `${column} eq ${typeof value === 'number' ? value : text(value)}`));
}

/** Both ends are included. */
export function inRange(column: string, range: { from?: string; to?: string } | undefined): string | undefined {
  const parts = [
    range?.from && `${column} ge datetime${text(new Date(range.from).toISOString())}`,
    range?.to && `${column} le datetime${text(new Date(range.to).toISOString())}`
  ].filter((part): part is string => !!part);
  return parts.length > 0 ? parts.join(' and ') : undefined;
}
