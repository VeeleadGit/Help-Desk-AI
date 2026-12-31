import { Icon, Layer } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, RobotMark, robotGreetings } from '../../components';
import { assistantStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Assistant.module.scss';
import { useAssistant } from './useAssistant';

/** The panel needs this long to leave the screen. */
const CLOSED_MS = 350;

/** Opens the conversation. Without AI the same panel searches the articles; while the app still finds out, AI is assumed. */
export function useAssistantCommand(): { text: string; icon: string; isSearch: boolean; open: () => void } {
  const { assistant, state } = useAssistant();
  const isSearch = state.access.mode === 'search';
  return { text: isSearch ? strings.searchInstead : strings.askInstead, icon: isSearch ? 'Search' : 'Robot', isSearch, open: () => assistant.open() };
}

/** The robot at the lower edge of the window. It stays in place while the page scrolls, beside the button that SharePoint may show in the corner. */
export const AssistantLauncher: React.FC = () => {
  const { user } = useApp();
  const { state: { isOpen, access } } = useAssistant();
  const { text, open } = useAssistantCommand();
  const button = React.useRef<HTMLButtonElement>(null);
  const wasOpen = React.useRef(isOpen);
  const greetings = React.useMemo(() => [strings.launcherHint, ...robotGreetings(user.person.name)], [user]);
  React.useEffect(() => {
    const hasClosed = wasOpen.current && !isOpen;
    wasOpen.current = isOpen;
    if (!hasClosed) {
      return undefined;
    }
    // The closed panel leaves the keyboard nowhere, unless the person went on to another place.
    const timer = setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        button.current?.focus();
      }
    }, CLOSED_MS);
    return () => clearTimeout(timer);
  }, [isOpen]);
  return (
    <Layer>
      <button ref={button} type="button" className={styles.launcher} aria-haspopup="dialog" aria-expanded={isOpen} onClick={open}>
        {access.mode === 'search' ? <Icon iconName="Search" aria-hidden /> : <RobotMark size={68} greetings={isOpen ? [] : greetings} isAtRightEdge />}
        <span>{text}</span>
      </button>
    </Layer>
  );
};

/** Common issues. A click opens the conversation with the words in the box: the person decides whether they are sent. */
export const AssistantTopics: React.FC = () => {
  const { assistant } = useAssistant();
  return (
    <ul className={styles.topics}>
      {[strings.example1, strings.example2, strings.example3, strings.example4, strings.example5].map(text => (
        <li key={text}>
          <button type="button" aria-haspopup="dialog" onClick={() => assistant.open(text)}><span>{text}</span><Icon iconName="ChevronRight" aria-hidden /></button>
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
