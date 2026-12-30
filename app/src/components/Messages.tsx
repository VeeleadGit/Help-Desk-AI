import { MessageBar, MessageBarType } from '@fluentui/react';
import * as React from 'react';
import type { AppError } from '../domain';
import { format, sharedStrings } from '../loc';
import styles from './components.module.scss';
import { errorText } from './format';

export type MessageKind = 'info' | 'success' | 'warning' | 'error';

export interface IMessage {
  kind: MessageKind;
  text: string;
  details?: string;
  action?: { text: string; onClick: () => void };
}

export interface IMessages {
  show: (message: IMessage) => void;
  showError: (error: AppError, ruleTexts?: Record<string, string>) => void;
  clear: () => void;
  /** Takes away what earlier steps reported and is older than `minAgeMs`, when another page opens or a new action starts. Warnings and errors with a button stay. */
  clearDone: (minAgeMs?: number) => void;
}

const MessagesContext = React.createContext<IMessages | undefined>(undefined);
const SUCCESS_SECONDS = 8;

const barTypes: Record<MessageKind, MessageBarType> = {
  info: MessageBarType.info,
  success: MessageBarType.success,
  warning: MessageBarType.warning,
  error: MessageBarType.error
};

export function describeError(error: AppError, ruleTexts?: Record<string, string>): Pick<IMessage, 'text' | 'details'> {
  return {
    text: errorText(error, ruleTexts),
    details: error.reference ? format(sharedStrings.errorReference, error.reference) : undefined
  };
}

/** Messages at the top of the app. Success goes away by itself, unless the pointer or focus is on it; errors stay until the next page or action. */
export const MessagesProvider: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const [messages, setMessages] = React.useState<(IMessage & { id: number; since: number })[]>([]);
  const nextId = React.useRef(1);
  const isHeld = React.useRef(false);

  const remove = React.useCallback((id: number) => setMessages(list => list.filter(item => item.id !== id)), []);
  const api = React.useMemo<IMessages>(() => ({
    show: message => {
      const id = nextId.current++;
      // An error never stands beside the success of an earlier step.
      setMessages(list => [
        ...list.filter(item => item.text !== message.text && !(message.kind === 'error' && item.kind === 'success')), { ...message, id, since: Date.now() }
      ].slice(-4));
      if (message.kind === 'success') {
        const tryRemove = (): void => {
          if (isHeld.current) {
            setTimeout(tryRemove, 1000);
          } else {
            remove(id);
          }
        };
        setTimeout(tryRemove, SUCCESS_SECONDS * 1000);
      }
    },
    showError: (error, ruleTexts) => api.show({ kind: 'error', ...describeError(error, ruleTexts) }),
    clear: () => setMessages([]),
    clearDone: (minAgeMs = 0) => setMessages(list => {
      const isOver = (item: IMessage): boolean => item.kind === 'success' || (item.kind === 'error' && !item.action);
      const kept = list.filter(item => !isOver(item) || Date.now() - item.since < minAgeMs);
      return kept.length === list.length ? list : kept;
    })
  }), [remove]);

  return (
    <MessagesContext.Provider value={api}>
      <div
        className={styles.messages}
        onMouseEnter={() => { isHeld.current = true; }}
        onMouseLeave={() => { isHeld.current = false; }}
        onFocus={() => { isHeld.current = true; }}
        onBlur={() => { isHeld.current = false; }}
      >
        {messages.map(item => <Bar key={item.id} message={item} onDismiss={() => remove(item.id)} />)}
      </div>
      {children}
    </MessagesContext.Provider>
  );
};

const Bar: React.FC<{ message: IMessage; onDismiss?: () => void }> = ({ message, onDismiss }) => (
  // MessageBar holds the live region ("alert" for errors, otherwise "status") and adds the text a moment later.
  <MessageBar
    messageBarType={barTypes[message.kind]}
    isMultiline
    onDismiss={onDismiss}
    dismissButtonAriaLabel={sharedStrings.dismiss}
  >
    {message.text}
    {message.details && <span className={styles.messageDetails}> {message.details}</span>}
    {message.action && (
      <>
        {' '}
        <button type="button" className={styles.linkButton} onClick={message.action.onClick}>{message.action.text}</button>
      </>
    )}
  </MessageBar>
);

export function useMessages(): IMessages {
  const messages = React.useContext(MessagesContext);
  if (!messages) {
    throw new Error('useMessages needs a MessagesProvider around it.');
  }
  return messages;
}

/** A message inside a page or dialog. */
export const InlineMessage: React.FC<{ kind: MessageKind; children?: React.ReactNode; onDismiss?: () => void }> = ({ kind, children, onDismiss }) => (
  <MessageBar
    className={styles.inlineMessage}
    messageBarType={barTypes[kind]}
    isMultiline
    onDismiss={onDismiss}
    dismissButtonAriaLabel={sharedStrings.dismiss}
  >
    {children}
  </MessageBar>
);

export const ErrorMessage: React.FC<{ error: AppError; ruleTexts?: Record<string, string>; onRetry?: () => void }> = ({ error, ruleTexts, onRetry }) => {
  const { text, details } = describeError(error, ruleTexts);
  return (
    <InlineMessage kind="error">
      {text}
      {details && <span className={styles.messageDetails}> {details}</span>}
      {onRetry && (
        <>
          {' '}
          <button type="button" className={styles.linkButton} onClick={onRetry}>{sharedStrings.retry}</button>
        </>
      )}
    </InlineMessage>
  );
};
