import { AppError, DEFAULT_PAGE_SIZE, type IPage, type IPageRequest, MAX_PAGE_SIZE } from '../../domain';

/** Cuts one page out of a filtered and sorted list. The cursor is the position, so it breaks if filters change. */
export function pageOf<T>(items: T[], request: IPageRequest): IPage<T> {
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, request.pageSize ?? DEFAULT_PAGE_SIZE));
  const start = request.cursor ? Number(request.cursor) : 0;
  if (isNaN(start)) {
    throw new AppError('validation', 'The page address is not valid.');
  }
  const end = start + size;
  return { items: items.slice(start, end).map(clone), nextCursor: end < items.length ? String(end) : undefined };
}

/** Stores hand out copies: a screen that changes an object must not change the list. */
export function clone<T>(value: T): T {
  if (value === null || typeof value !== 'object' || value instanceof Blob) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(clone) as unknown as T;
  }
  const copy: Record<string, unknown> = {};
  Object.keys(value).forEach(key => {
    copy[key] = clone((value as Record<string, unknown>)[key]);
  });
  return copy as T;
}

export function inRange(value: string | undefined, range: { from?: string; to?: string } | undefined): boolean {
  if (!range || (!range.from && !range.to)) {
    return true;
  }
  if (!value) {
    return false;
  }
  const time = Date.parse(value);
  return (!range.from || time >= Date.parse(range.from)) && (!range.to || time <= Date.parse(range.to));
}

export function contains(text: string, search: string): boolean {
  return text.toLowerCase().indexOf(search.trim().toLowerCase()) >= 0;
}

export function sameText(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
}
