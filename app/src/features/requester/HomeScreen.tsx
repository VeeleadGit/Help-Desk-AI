import * as React from 'react';
import { dayPart, firstName, InlineMessage, Page, RobotMark, robotGreetings, Tile, useAsync } from '../../components';
import { format, requesterStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { AskArea, CommonQuestions, useHasAi, useHasConversation } from '../assistant';
import styles from './Requester.module.scss';

/** "Good morning, Nadia", by the clock of the person. */
export function greeting(name: string, now: Date = new Date()): string {
  const part = dayPart(now);
  return format(part === 'morning' ? strings.homeMorning : part === 'afternoon' ? strings.homeAfternoon : strings.homeEvening, firstName(name));
}

/** Start page of a requester: the AI assistant. Without AI the same page searches the articles. The own tickets have a page of their own. */
const HomeScreen: React.FC = () => {
  const { services, user } = useApp();
  const hasAi = useHasAi();
  const hasAnswers = useHasConversation();
  const pending = useAsync(async () => (await services.tickets.query({ statuses: ['Pending'], pageSize: 50 })).items.length, [services]).data ?? 0;
  return (
    <Page isTitleHidden title={hasAi ? strings.homeTitle : strings.homeSearchTitle}>
      {pending > 0 && (
        <InlineMessage kind="warning">
          {pending === 1 ? strings.homeOne : format(strings.homeMany, pending)} <RouteLink to="/tickets" query={{ status: 'Pending' }}>{strings.homeOpen}</RouteLink>
        </InlineMessage>
      )}
      <div className={`${styles.ask} ${hasAnswers ? styles.askWithAnswers : ''}`}>
        {!hasAnswers && (
          <div className={styles.askHead}>
            {hasAi ? <RobotMark size={112} greetings={robotGreetings(user.person.name)} /> : <Tile icon="Search" />}
            <h2>{greeting(user.person.name)}</h2>
            <p><strong>{hasAi ? strings.homeAsk : strings.homeSearchAsk}</strong></p>
            <p>{hasAi ? strings.homeAskHint : strings.homeSearchAskHint}</p>
          </div>
        )}
        <AskArea />
        {!hasAnswers && <CommonQuestions />}
      </div>
    </Page>
  );
};
export default HomeScreen;
