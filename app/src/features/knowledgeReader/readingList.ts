import type { IArticle } from '../../domain';

/** An article as the reader needs it for "previous" and "next". */
export interface IReadingItem {
  key: string;
  title: string;
}

let items: IReadingItem[] = [];

/** The list remembers what it showed last, so that the reader can go through it. Kept in memory only. */
export function rememberList(articles: readonly IArticle[]): void {
  items = articles.map(({ key, title }) => ({ key, title }));
}

/** Empty when the article was opened from somewhere else, for example from a link in an answer. */
export function neighboursOf(key: string): { previous?: IReadingItem; next?: IReadingItem } {
  const index = items.findIndex(item => item.key === key);
  return index < 0 ? {} : { previous: items[index - 1], next: items[index + 1] };
}
