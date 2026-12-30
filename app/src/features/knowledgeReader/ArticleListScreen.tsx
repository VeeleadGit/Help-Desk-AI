import * as React from 'react';
import type { IArticle, ICategory, ISubCategory } from '../../domain';
import {
  AsyncView, Badge, DefaultButton, EmptyState, formatDate, type IOption, ListToolbar, Page, SelectInput, Surface, TextInput, useAsync,
  useDebounced, usePagedList
} from '../../components';
import { format, knowledgeReaderStrings, plural, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import styles from './KnowledgeReader.module.scss';
import { type ArticleSort, type IArticleFilters, loadArticles, readArticleFilters, SEARCH_LIMIT, writeArticleFilters } from './loadArticles';
import { rememberList } from './readingList';

const PAGE_SIZE = 20;
/** Key of "All": item IDs start at 1. */
const ALL = 0;

/** Published articles for everybody: search, category, and the way to the reader. */
const ArticleListScreen: React.FC = () => {
  const { services, role } = useApp();
  const { location, navigate } = useRouter();
  const filters = readArticleFilters(location.query);
  const [text, setText] = React.useState(filters.text);
  const settled = useDebounced(text);
  const change = (next: Partial<IArticleFilters>): void =>
    navigate('/knowledge', { query: writeArticleFilters({ ...filters, text, ...next }), replace: true });

  const written = React.useRef(filters.text);
  React.useEffect(() => {
    if (settled.trim() !== written.current.trim()) {
      written.current = settled;
      change({ text: settled });
    }
    // Only a pause in typing writes the address.
  }, [settled]);
  React.useEffect(() => {
    // The address changed elsewhere, for example through the menu.
    if (filters.text.trim() !== written.current.trim()) {
      written.current = filters.text;
      setText(filters.text);
    }
  }, [filters.text]);

  // Without the lists of categories the page still works; only the two filters are missing.
  const categories = useAsync(async (): Promise<[ICategory[], ISubCategory[]]> =>
    Promise.all([services.configuration.listCategories(), services.configuration.listSubCategories()]), [services]);
  const [allCategories, allSubCategories] = categories.data ?? [[], []];
  const subCategories = allSubCategories.filter(item => item.categoryId === filters.categoryId);

  const list = usePagedList(request => loadArticles(services, filters, request), [services, role, JSON.stringify(filters)], PAGE_SIZE);
  React.useEffect(() => rememberList(list.items), [list.data]);

  const isSearch = !!filters.text.trim();
  const isFiltered = isSearch || !!filters.categoryId;
  const options = (items: readonly { id: number; name: string }[]): IOption<number>[] =>
    [{ key: ALL, text: sharedStrings.all }, ...items.map(({ id, name }) => ({ key: id, text: name }))];
  const sorts: IOption<ArticleSort>[] = [{ key: 'newest', text: knowledgeReaderStrings.sortNewest }, { key: 'title', text: knowledgeReaderStrings.sortTitle }];

  return (
    <Page title={knowledgeReaderStrings.title} subtitle={knowledgeReaderStrings.subtitle}>
      <Surface>
        <ListToolbar label={knowledgeReaderStrings.filters} count={[filters.categoryId, filters.subCategoryId].filter(Boolean).length}
          search={<TextInput label={knowledgeReaderStrings.search} type="search" placeholder={knowledgeReaderStrings.searchHint} value={text} onChange={setText} maxLength={200} />}
          // Search results stay in the order of the best match.
          extra={!isSearch && <SelectInput label={knowledgeReaderStrings.sort} value={filters.sort} options={sorts} onChange={sort => change({ sort })} />}
          onClear={isFiltered ? () => {
            written.current = '';
            setText('');
            navigate('/knowledge', { replace: true });
          } : undefined}>
          {allCategories.length > 0 && (
            <SelectInput label={knowledgeReaderStrings.category} value={filters.categoryId ?? ALL} options={options(allCategories)}
              onChange={id => change({ categoryId: id || undefined, subCategoryId: undefined })} />
          )}
          {subCategories.length > 0 && (
            <SelectInput label={knowledgeReaderStrings.subCategory} value={filters.subCategoryId ?? ALL} options={options(subCategories)}
              onChange={id => change({ subCategoryId: id || undefined })} />
          )}
        </ListToolbar>
        <div aria-live="polite">
          {isSearch && list.data && !list.isLoading && (
            <p className={styles.count}>
              {plural(list.items.length, knowledgeReaderStrings.resultsOne, knowledgeReaderStrings.results)}
              {list.items.length >= SEARCH_LIMIT && ` ${format(knowledgeReaderStrings.resultsLimit, SEARCH_LIMIT)}`}
            </p>
          )}
        </div>
        <AsyncView state={list} isEmpty={page => page.items.length === 0 && list.page === 1}
          empty={isFiltered
            ? <EmptyState icon="Search" title={knowledgeReaderStrings.noMatches} text={knowledgeReaderStrings.noMatchesHint}><HelpLink /></EmptyState>
            : <EmptyState icon="Library" title={knowledgeReaderStrings.empty} text={knowledgeReaderStrings.emptyHint}><HelpLink /></EmptyState>}>
          {page => (
            <ul className={styles.list} aria-label={knowledgeReaderStrings.list}>
              {page.items.map(article => <ArticleItem key={article.key} article={article} isOutdated={services.knowledge.isPossiblyOutdated(article)} />)}
            </ul>
          )}
        </AsyncView>
        {(list.page > 1 || list.hasNext) && (
          <nav className={styles.paging} aria-label={knowledgeReaderStrings.list}>
            <DefaultButton text={sharedStrings.previousPage} disabled={list.page === 1 || list.isLoading} onClick={list.previous} />
            <span aria-live="polite">{format(sharedStrings.pageNumber, list.page)}</span>
            <DefaultButton text={sharedStrings.nextPage} disabled={!list.hasNext || list.isLoading} onClick={list.next} />
          </nav>
        )}
      </Surface>
    </Page>
  );
};
export default ArticleListScreen;

const ArticleItem: React.FC<{ article: IArticle; isOutdated: boolean }> = ({ article, isOutdated }) => (
  <li className={styles.item}>
    <h2 className={styles.itemTitle}><RouteLink to={`/knowledge/${article.key}`}>{article.title}</RouteLink></h2>
    {article.summary && <p className={styles.summary}>{article.summary}</p>}
    <div className={styles.details}>
      {article.categoryName && <span>{[article.categoryName, article.subCategoryName].filter(Boolean).join(' / ')}</span>}
      {article.publishedAt && <span>{format(knowledgeReaderStrings.published, formatDate(article.publishedAt))}</span>}
      {isOutdated && <Badge tone="warning">{knowledgeReaderStrings.mayBeOutdated}</Badge>}
    </div>
  </li>
);

/** Every role can create a ticket; the shell opens the form of the active role. */
export const HelpLink: React.FC = () => (
  <span className={styles.help}>{knowledgeReaderStrings.needHelp} <RouteLink to="/tickets/new">{knowledgeReaderStrings.createTicket}</RouteLink></span>
);
