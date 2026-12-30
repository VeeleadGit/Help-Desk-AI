import * as React from 'react';
import { Badge, DefaultButton, formatDate, formatDateTime, formatTime, IconButton, Initials, RichText } from '../../components';
import type { IConversationEntry } from '../../domain';
import { format, ticketDetailStrings as strings } from '../../loc';
import { type ConversationFilter, filterEntries } from './entries';
import { FileLink } from './FileLink';
import styles from './TicketDetail.module.scss';

const SHOWN = 50;

export interface IConversationProps {
  entries: readonly IConversationEntry[];
  isStaff: boolean;
  /** Staff can look at the replies or the notes alone. */
  filter: ConversationFilter;
  /** The text of the ticket itself: the first message of the requester. */
  opening: { name: string; at: string; html: string };
  /** Staff only. */
  onFlag?: (entry: IConversationEntry, flags: { isImportant?: boolean; isUrgent?: boolean }) => void;
  isBusy?: boolean;
}

/** The ticket as a chat: the own side on the right, the other on the left, notes in amber. Oldest first; a long one starts with the latest entries. */
export const Conversation: React.FC<IConversationProps> = ({ entries, isStaff, opening, filter, onFlag, isBusy }) => {
  const [limit, setLimit] = React.useState(SHOWN);
  const matching = filterEntries(entries, isStaff ? filter : 'all');
  const hidden = Math.max(0, matching.length - limit);
  const shown = matching.slice(hidden);
  // Starts at the newest message, and goes there again when one is added.
  const frame = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (frame.current) {
      frame.current.scrollTop = frame.current.scrollHeight;
    }
  }, [entries.length, filter]);

  let day = hidden > 0 ? '' : formatDate(opening.at);
  const dayBefore = (at: string): React.ReactNode => {
    const next = formatDate(at);
    const isNew = next !== day;
    day = next;
    return isNew && <div className={styles.chatDay}><span>{next}</span></div>;
  };
  return (
    <div className={styles.chatFrame}>
      {/* Focusable, so that the keyboard can scroll it. */}
      <div ref={frame} className={styles.chat} role="region" aria-label={strings.tabConversation} tabIndex={0}>
        {hidden > 0 ? <DefaultButton text={format(strings.showEarlier, Math.min(hidden, SHOWN))} onClick={() => setLimit(limit + SHOWN)} /> : (
          <>
            <div className={styles.chatDay}><span>{day}</span></div>
            <Bubble id="hd-opening" name={opening.name} at={opening.at} isOwn={!isStaff} title={strings.description}>
              {opening.html ? <RichText html={opening.html} /> : <p>{strings.noDescription}</p>}
            </Bubble>
          </>
        )}
        {shown.map(entry => (
          <React.Fragment key={entry.id}>
            {dayBefore(entry.at)}
            <Entry entry={entry} isStaff={isStaff} onFlag={onFlag} isBusy={isBusy} />
          </React.Fragment>
        ))}
        {entries.length === 0 && <div className={styles.chatEvent}>{strings.conversationEmpty}</div>}
        {entries.length > 0 && matching.length === 0 && <div className={styles.chatEvent}>{strings.conversationEmptyFilter}</div>}
      </div>
    </div>
  );
};

/** One message: portrait, name and time, and the text in a rounded box. */
const Bubble: React.FC<{
  id: string; name: string; at: string; isOwn: boolean; isNote?: boolean; title?: string; badges?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode;
}> = ({ id, name, at, isOwn, isNote, title, badges, actions, children }) => (
  <article className={`${styles.message} ${isOwn ? styles.messageOwn : ''} ${isNote ? styles.messageNote : ''}`} aria-labelledby={id}>
    <Initials name={name} />
    <div className={styles.messageBody}>
      <h3 id={id} className={styles.messageHead}>{name} <span className={styles.meta} title={formatDateTime(at)}>{formatTime(at)}</span></h3>
      <div className={styles.bubble}>
        {title && <div className={styles.bubbleTitle}>{title}</div>}
        {children}
      </div>
      {(badges || actions) && <div className={styles.messageFoot}>{badges}{actions}</div>}
    </div>
  </article>
);

const Entry: React.FC<Pick<IConversationProps, 'isStaff' | 'onFlag' | 'isBusy'> & { entry: IConversationEntry }> = ({ entry, isStaff, onFlag, isBusy }) => {
  const isNote = entry.visibility === 'internal';
  if (entry.kind !== 'reply') {
    return (
      <div className={styles.chatEvent}>
        <RichText html={entry.html} basicOnly /> <span className={styles.meta}>{entry.by.name}, {formatTime(entry.at)}</span>
      </div>
    );
  }
  return (
    <Bubble id={`hd-entry-${entry.id}`} name={entry.by.name} at={entry.at} isNote={isNote} isOwn={entry.fromRequester ? !isStaff : isStaff}
      badges={
        <>
          {/* Said in words, because colour and side alone must not separate a note from a reply. */}
          {isNote && <Badge tone="warning" title={strings.internalNoteHint}>{strings.internalNote}</Badge>}
          {!isNote && !entry.isForeign && <span className={styles.meta}>{entry.fromRequester ? strings.requester : strings.staff}</span>}
          {entry.isForeign && <Badge tone="danger">{strings.foreign}</Badge>}
          {entry.copiedFrom && <Badge tone="info">{format(strings.copiedFrom, entry.copiedFrom)}</Badge>}
          {entry.isUrgent && <Badge tone="danger">{strings.urgent}</Badge>}
          {entry.isImportant && <Badge tone="warning">{strings.important}</Badge>}
        </>
      }
      actions={isStaff && onFlag && (
        <span role="group" className={styles.messageActions} aria-label={format(strings.entryActions, entry.by.name, formatDateTime(entry.at))}>
          <FlagButton icon="Ringer" isOn={entry.isUrgent} on={strings.markUrgent} off={strings.unmarkUrgent} disabled={isBusy}
            onClick={() => onFlag(entry, { isUrgent: !entry.isUrgent })} />
          <FlagButton icon="Important" isOn={entry.isImportant} on={strings.markImportant} off={strings.unmarkImportant} disabled={isBusy}
            onClick={() => onFlag(entry, { isImportant: !entry.isImportant })} />
        </span>
      )}>
      {entry.isForeign && <p className={styles.foreignHint}>{strings.foreignHint}</p>}
      <RichText html={entry.html} />
      {entry.attachments.length > 0 && (
        <ul className={styles.files} aria-label={strings.entryFiles}>
          {entry.attachments.map(file => <li key={file.fileName}><FileLink file={file} /></li>)}
        </ul>
      )}
    </Bubble>
  );
};

const FlagButton: React.FC<{ icon: string; isOn: boolean; on: string; off: string; disabled?: boolean; onClick: () => void }> = props => (
  <IconButton iconProps={{ iconName: props.icon }} title={props.isOn ? props.off : props.on} ariaLabel={props.isOn ? props.off : props.on}
    checked={props.isOn} disabled={props.disabled} onClick={props.onClick} />
);
