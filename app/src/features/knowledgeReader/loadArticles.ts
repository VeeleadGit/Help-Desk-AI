import type { IArticle, IPage } from '../../domain';
import type { IServices } from '../../services/contracts';

export type ArticleSort = 'newest' | 'title';

export interface IArticleFilters {
  text: string;
  categoryId?: number;
  subCategoryId?: number;
  sort: ArticleSort;
}

/** Results of a text search come best match first and are not paged. */
export const SEARCH_LIMIT = 50;

export function readArticleFilters(query: Record<string, string>): IArticleFilters {
  const id = (value: string | undefined): number | undefined => (/^[1-9]\d{0,9}$/.test(value ?? '') ? Number(value) : undefined);
  const categoryId = id(query.category);
  return {
    text: (query.q ?? '').slice(0, 200),
    categoryId,
    subCategoryId: categoryId && id(query.sub),
    sort: query.sort === 'title' ? 'title' : 'newest'
  };
}

export function writeArticleFilters(filters: IArticleFilters): Record<string, string | undefined> {
  return {
    q: filters.text.trim() || undefined,
    category: filters.categoryId ? String(filters.categoryId) : undefined,
    sub: filters.categoryId && filters.subCategoryId ? String(filters.subCategoryId) : undefined,
    sort: filters.sort === 'title' ? 'title' : undefined
  };
}

/** Published articles only, also for staff: drafts are found in knowledge management. */
export async function loadArticles(
  services: IServices, filters: IArticleFilters, request: { cursor?: string; pageSize: number }
): Promise<IPage<IArticle>> {
  const { text, categoryId, subCategoryId, sort } = filters;
  if (text.trim()) {
    const found = await services.knowledge.search(text, SEARCH_LIMIT);
    return {
      items: found.filter(article => (!categoryId || article.categoryId === categoryId) && (!subCategoryId || article.subCategoryId === subCategoryId))
    };
  }
  return services.knowledge.query({
    ...request, statuses: ['Published'], categoryId, subCategoryId,
    sortBy: sort === 'title' ? 'title' : 'publishedAt', sortDescending: sort !== 'title'
  });
}
