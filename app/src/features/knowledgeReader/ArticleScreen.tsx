import * as React from 'react';
import type { IArticle, IArticleContent } from '../../domain';
import { ArticleStatusBadge, AsyncView, EmptyState, formatDate, InlineMessage, Page, RichText, Section, Surface, useAsync } from '../../components';
import { format, knowledgeReaderStrings, sharedStrings, supervisorStrings } from '../../loc';
import { isEmptyHtml } from '../../services';
import { useApp } from '../../shell/context';
import { VIEW_HOME, ViewContext } from '../../shell/menu';
import { RouteLink, useRouter } from '../../shell/router';
import { HelpLink } from './ArticleListScreen';
import styles from './KnowledgeReader.module.scss';
import { neighboursOf } from './readingList';

const SLOW_AFTER = 10000;

/** One article. The address holds its stable key, or the item ID in older links. */
const ArticleScreen: React.FC = () => {
  const { services, role } = useApp();
  const { params } = useRouter();
  const view = React.useContext(ViewContext);
  const content = useAsync(async () => {
    const article = await services.knowledge.find(params.id);
    return services.knowledge.getContent(article.id, article.isArchived);
  }, [services, role, params.id]);
  // The content of the previous article must not stand under a new address.
  const isCurrent = content.data && (content.data.article.key === params.id || String(content.data.article.id) === params.id);
  const state = { ...content, data: isCurrent ? content.data : undefined };
  const isSlow = useIsSlow(state.isLoading && !state.data, params.id);

  // Articles are opened from an answer, a ticket or the search. The start page of the current role is the one place all of them share.
  const back = <RouteLink to={VIEW_HOME[view]}>{view === 'requester' ? knowledgeReaderStrings.backToStart : supervisorStrings.backToToday}</RouteLink>;

  return (
    <Page title={state.data?.article.title ?? knowledgeReaderStrings.title} back={back}>
      {isSlow && <InlineMessage kind="info">{knowledgeReaderStrings.slow}</InlineMessage>}
      <AsyncView state={state} loadingLabel={knowledgeReaderStrings.loadingContent}>
        {data => <Surface><Article content={data} isOutdated={services.knowledge.isPossiblyOutdated(data.article)} /></Surface>}
      </AsyncView>
    </Page>
  );
};
export default ArticleScreen;

const Article: React.FC<{ content: IArticleContent; isOutdated: boolean }> = ({ content, isOutdated }) => {
  const { article, attachments, canDisplay, html } = content;
  const { previous, next } = neighboursOf(article.key);
  return (
    <article className={styles.article}>
      {article.isArchived
        ? <InlineMessage kind="warning">{knowledgeReaderStrings.archived}</InlineMessage>
        : article.status !== 'Published' && <InlineMessage kind="warning">{knowledgeReaderStrings.notPublished} <ArticleStatusBadge status={article.status} /></InlineMessage>}
      {article.status === 'Published' && isOutdated && <InlineMessage kind="warning">{knowledgeReaderStrings.outdated}</InlineMessage>}
      <Facts article={article} />
      {canDisplay ? (
        isEmptyHtml(html)
          ? <EmptyState icon="Document" title={knowledgeReaderStrings.noContent} text={<OpenFile article={article} />} />
          : <RichText html={html} className={styles.body} />
      ) : (
        <EmptyState icon="Document" title={knowledgeReaderStrings.cannotShow} text={knowledgeReaderStrings.cannotShowHint}><OpenFile article={article} /></EmptyState>
      )}
      {(attachments.length > 0 || (canDisplay && article.fileType === 'docx')) && (
        <Section title={knowledgeReaderStrings.attachments}>
          <ul className={styles.files}>
            {/* A Word document is shown as simple text, so the original stays one click away. */}
            {canDisplay && article.fileType === 'docx' && <li><OpenFile article={article} /></li>}
            {attachments.map(file => <li key={file.url}><FileLink url={file.url} text={file.fileName} /></li>)}
          </ul>
        </Section>
      )}
      {(previous || next) && (
        <nav className={styles.neighbours} aria-label={knowledgeReaderStrings.otherArticles}>
          {previous ? <RouteLink to={`/knowledge/${previous.key}`}>{format(knowledgeReaderStrings.previous, previous.title)}</RouteLink> : <span />}
          {next && <RouteLink to={`/knowledge/${next.key}`}>{format(knowledgeReaderStrings.next, next.title)}</RouteLink>}
        </nav>
      )}
      <HelpLink />
    </article>
  );
};

const Facts: React.FC<{ article: IArticle }> = ({ article }) => {
  const facts: [string, string | undefined][] = [
    [knowledgeReaderStrings.category, [article.categoryName, article.subCategoryName].filter(Boolean).join(' / ')],
    [knowledgeReaderStrings.version, article.version],
    [knowledgeReaderStrings.publishedOn, formatDate(article.publishedAt)],
    [knowledgeReaderStrings.approvedBy, article.approvedBy?.name],
    [knowledgeReaderStrings.tags, article.tags.join(', ')]
  ];
  return (
    <dl className={styles.facts}>
      {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
};

const OpenFile: React.FC<{ article: IArticle }> = ({ article }) => (
  article.url ? <FileLink url={article.url} text={article.fileType === 'other' ? format(knowledgeReaderStrings.openFile, article.fileName) : knowledgeReaderStrings.openOriginal} /> : null
);

/** Addresses come from SharePoint. Anything that is not a web address is shown as text only. */
const FileLink: React.FC<{ url: string; text: string }> = ({ url, text }) => (
  /^(https:\/\/|\/(?!\/)|blob:)/i.test(url)
    ? <a href={url} target="_blank" rel="noopener noreferrer" data-interception="off">{text} {sharedStrings.opensInNewTab}</a>
    : <span>{text}</span>
);

/** True when loading takes long. It never stops the request, because a large Word document can need the time. */
function useIsSlow(isLoading: boolean, key: string): boolean {
  const [isSlow, setIsSlow] = React.useState(false);
  React.useEffect(() => {
    setIsSlow(false);
    if (!isLoading) {
      return undefined;
    }
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER);
    return () => clearTimeout(timer);
  }, [isLoading, key]);
  return isSlow;
}
