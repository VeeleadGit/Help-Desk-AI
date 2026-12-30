import { ROLES } from '../../domain';
import { knowledgeReaderStrings } from '../../loc';
import type { IRoute } from '../../shell/routing';

/** One article, opened from an answer, a search result or a suggestion. There is no list: the documents are managed in SharePoint. */
export const knowledgeReaderRoutes: IRoute[] = [
  {
    path: '/knowledge/:id', roles: ROLES, title: () => knowledgeReaderStrings.title,
    load: () => import(/* webpackChunkName: 'hd-knowledge' */ './ArticleScreen')
  }
];
