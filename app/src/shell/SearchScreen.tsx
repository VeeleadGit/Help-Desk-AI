import * as React from 'react';
import { AsyncView, EmptyState, ErrorMessage, Page, Row, Rows, Section, StatusBadge, useAsync } from '../components';
import { AskInstead } from '../features/assistant';
import { format, shellStrings } from '../loc';
import { parseRefNumber } from '../rules';
import { useApp } from './context';
import { useRouter } from './router';

/** Results of the search box in the header: tickets the user may see, and published articles. */
const SearchScreen: React.FC = () => {
  const { services, role } = useApp();
  const text = useRouter().location.query.q ?? '';
  const id = parseRefNumber(text);
  const tickets = useAsync(async () => {
    const [byNumber, byText] = await Promise.all([
      id ? services.tickets.query({ ids: [id], pageSize: 1 }) : Promise.resolve({ items: [] }),
      services.tickets.query({ text, pageSize: 20 })
    ]);
    return [...byNumber.items, ...byText.items.filter(ticket => ticket.id !== id)];
  }, [text, role, services]);
  const articles = useAsync(() => services.knowledge.search(text, 20), [text, services]);
  const isNothingFound = tickets.data?.length === 0 && articles.data?.length === 0 && !tickets.isLoading && !articles.isLoading;

  return (
    <Page title={format(shellStrings.searchTitle, text)} commands={<AskInstead text={text} />}>
      {isNothingFound ? (
        <EmptyState icon="Search" title={format(shellStrings.searchNoResults, text)} text={shellStrings.searchHint} />
      ) : (
        <>
          <Section title={shellStrings.searchTickets}>
            <AsyncView state={tickets} isEmpty={items => items.length === 0} empty={<p>{shellStrings.searchNone}</p>}>
              {items => (
                <Rows>
                  {items.map(ticket => (
                    <Row key={ticket.id} to={`/tickets/${ticket.id}`} title={`${ticket.number}: ${ticket.title}`}><StatusBadge status={ticket.status} /></Row>
                  ))}
                </Rows>
              )}
            </AsyncView>
          </Section>
          <Section title={shellStrings.searchArticles}>
            {articles.error && !articles.data ? <ErrorMessage error={articles.error} onRetry={articles.reload} /> : (
              <AsyncView state={articles} isEmpty={items => items.length === 0} empty={<p>{shellStrings.searchNone}</p>}>
                {items => (
                  <Rows>{items.map(article => <Row key={article.key} to={`/knowledge/${article.key}`} title={article.title} text={article.categoryName} />)}</Rows>
                )}
              </AsyncView>
            )}
          </Section>
        </>
      )}
    </Page>
  );
};
export default SearchScreen;
