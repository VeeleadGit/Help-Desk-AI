import * as React from 'react';
import { DefaultButton } from '../../components';
import { assistantStrings as strings } from '../../loc';
import styles from './Assistant.module.scss';
import { Conversation } from './AssistantHost';
import { NoticeCard } from './NoticeCard';
import { PanelFocus, PanelFocusProvider } from './panelFocus';
import { QuestionBox } from './QuestionBox';
import { useAssistant, useCreateTicket } from './useAssistant';

/**
 * The question box and the answers on a page. It is the same conversation as in the panel. The page is a start page and not
 * only for questions, so the notice about AI appears with the first question and before that question is sent.
 */
export const AskArea: React.FC = () => {
  const [focus] = React.useState(() => new PanelFocus());
  const { assistant, state } = useAssistant();
  const createTicket = useCreateTicket(assistant);
  const [isNoticeWanted, setIsNoticeWanted] = React.useState(false);
  const [isAboutOpen, setIsAboutOpen] = React.useState(false);
  const isNotice = isNoticeWanted && state.access.mode === 'ai' && state.isNoticeNeeded;
  const hasAnswers = useHasConversation();
  return (
    <PanelFocusProvider value={focus}>
      <div className={styles.page}>
        <Conversation isPage isNoticeWanted={isNoticeWanted} onNoticeDone={() => {
          setIsNoticeWanted(false);
          focus.follow();
          assistant.ask().catch(() => undefined);
        }} />
        {!isNotice && (
          <QuestionBox onNoticeNeeded={() => setIsNoticeWanted(true)}>
            {hasAnswers && <DefaultButton iconProps={{ iconName: 'Ticket' }} text={strings.createTicket} ariaDescription={strings.createTicketLong} onClick={createTicket} />}
          </QuestionBox>
        )}
        {!isNotice && state.access.mode === 'ai' && state.notice && (
          <div className={styles.pageFoot}>
            <button type="button" className={styles.link} aria-expanded={isAboutOpen} onClick={() => setIsAboutOpen(!isAboutOpen)}>{strings.noticeShow}</button>
          </div>
        )}
        {isAboutOpen && !isNotice && state.notice && <NoticeCard notice={state.notice} />}
      </div>
    </PanelFocusProvider>
  );
};

/** Whether questions were asked, so that the page can make room for the answers. */
export function useHasConversation(): boolean {
  const { state } = useAssistant();
  return state.turns.length > 0 || !!state.working;
}

/** False when the article search stands in for AI. While the app still finds out, AI is assumed, so that nothing jumps. */
export function useHasAi(): boolean {
  return useAssistant().state.access.mode !== 'search';
}

/** Common questions. A click fills the box only: the user decides whether the question is sent. */
export const CommonQuestions: React.FC = () => {
  const { assistant } = useAssistant();
  return (
    <ul className={styles.suggestions}>
      {[strings.example1, strings.example2, strings.example3].map(text => (
        <li key={text}>
          <button type="button" className={styles.suggestion} onClick={() => {
            assistant.setText(text);
            document.querySelector<HTMLElement>('[data-first-focus]')?.focus();
          }}>{text}</button>
        </li>
      ))}
    </ul>
  );
};

/** From the search: hands the words over to the assistant, which then waits for "Send". Opened again for the same words, it keeps what was typed since. */
export const AskInstead: React.FC<{ text: string }> = ({ text }) => {
  const { assistant } = useAssistant();
  const handedOver = React.useRef<string>();
  return (
    <DefaultButton iconProps={{ iconName: 'Robot' }} text={strings.askInstead} aria-haspopup="dialog" onClick={() => {
      if (handedOver.current !== text) {
        assistant.setText(text);
        handedOver.current = text;
      }
      assistant.open();
    }} />
  );
};
