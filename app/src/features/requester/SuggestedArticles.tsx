import * as React from 'react';
import { Row, Rows, Section, useAsync, useDebounced } from '../../components';
import { requesterStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';

const SHOWN = 3;
const MIN_LENGTH = 4;

/** Articles for the subject while it is typed. Only a help: without a result, or when the search fails, nothing is shown. */
export const SuggestedArticles: React.FC<{ subject: string }> = ({ subject }) => {
  const { knowledge } = useServices();
  const text = useDebounced(subject.trim());
  const found = useAsync(async () => (text.length < MIN_LENGTH ? [] : (await knowledge.search(text, SHOWN)).slice(0, SHOWN)), [knowledge, text]);
  const articles = found.data ?? [];
  return (
    <div aria-live="polite">
      {articles.length > 0 && !found.error && (
        <Section title={strings.helpTitle} subtitle={strings.helpHint}>
          <Rows>{articles.map(article => <Row key={article.key} to={`/knowledge/${article.key}`} title={article.title} text={article.summary} />)}</Rows>
        </Section>
      )}
    </div>
  );
};
