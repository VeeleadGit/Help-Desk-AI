import * as React from 'react';
import { DefaultButton, InlineMessage, Modal, PrimaryButton, TextInput } from '../../components';
import { configurationStrings as strings, format, sharedStrings, standardMessages } from '../../loc';
import { fillPlaceholders, placeholdersFor, type StaffEvent, unknownPlaceholders } from '../../rules';
import styles from './Configuration.module.scss';

export interface ITextDialogProps {
  event: StaffEvent;
  title: string;
  message: string;
  onApply: (message: string) => void;
  onClose: () => void;
}

/** Text of one event, with a preview on sample values. */
export const TextDialog: React.FC<ITextDialogProps> = ({ event, title, onApply, onClose, ...stored }) => {
  const [message, setMessage] = React.useState(stored.message);
  const known = placeholdersFor(event);
  const error = checkText(message);
  const empty = findPlaceholders(message).filter(name => !isIn(known, name) && unknownPlaceholders(`[${name}]`).length === 0);

  return (
    <Modal title={title} text={strings.placeholdersHint} size="large" isOpen onClose={onClose} footer={(
      <>
        <PrimaryButton text={strings.textApply} onClick={() => {
          if (!error) {
            onApply(message.trim());
          }
        }} />
        <DefaultButton text={sharedStrings.cancel} onClick={onClose} />
      </>
    )}>
      <p><strong>{strings.standardText}:</strong> {standardMessages()[event]}</p>
      <TextInput label={strings.message} hint={strings.messageHint} isMultiline rows={3} maxLength={1000} value={message} onChange={setMessage} error={error} />
      <Placeholders names={known} onAdd={name => setMessage(`${message}${message && !/\s$/.test(message) ? ' ' : ''}[${name}]`)} />
      {message.trim() && <Preview><div className={styles.preview}>{fillPlaceholders(message, sampleValues())}</div></Preview>}
      {empty.length > 0 && <InlineMessage kind="warning">{format(strings.placeholdersEmpty, empty.map(name => `[${name}]`).join(', '))}</InlineMessage>}
      <p className={styles.hint}>{strings.textApplyHint}</p>
    </Modal>
  );
};

function checkText(text: string): string | undefined {
  const unknown = unknownPlaceholders(text);
  return unknown.length > 0 ? format(strings.placeholdersUnknown, unknown.join(', ')) : undefined;
}

function findPlaceholders(text: string): string[] {
  const names = (text.match(/\[([A-Za-z][A-Za-z ]*)\]/g) ?? []).map(item => item.slice(1, -1).trim());
  return names.filter((name, index) => names.indexOf(name) === index);
}

function isIn(names: readonly string[], name: string): boolean {
  return names.some(item => item.toLowerCase() === name.toLowerCase());
}

function sampleValues(): Record<string, string> {
  return {
    'Ticket ID': strings.sampleTicket, 'Display Name': strings.samplePerson, 'Old Status': strings.sampleOldStatus, 'New Status': strings.sampleNewStatus,
    'Agent Name': strings.sampleAgent, 'KB ID': strings.sampleArticleId, 'KB Article Title': strings.sampleArticle, 'Author Name': strings.samplePerson,
    'Approver Name': strings.sampleAgent
  };
}

const Preview: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <div role="group" aria-label={strings.preview}><span className={styles.subtle}>{strings.preview}</span>{children}</div>
);

const Placeholders: React.FC<{ names: readonly string[]; onAdd: (name: string) => void }> = ({ names, onAdd }) => (names.length === 0 ? null : (
  <div role="group" aria-label={strings.placeholders} className={styles.inline}>
    <span>{strings.placeholders}:</span>
    {names.map(name => <DefaultButton key={name} text={name} onClick={() => onAdd(name)} />)}
  </div>
));
