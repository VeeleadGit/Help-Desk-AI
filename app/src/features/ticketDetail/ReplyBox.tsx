import { Icon } from '@fluentui/react';
import * as React from 'react';
import {
  FilePicker, InlineMessage, PrimaryButton, RichTextEditor, statusText, useAction, useMessages
} from '../../components';
import type { IFileUpload, ITicketClassification, TicketStatus } from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { replyTakesOver } from '../../rules';
import type { ITicketDetail } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { useUnsavedChanges } from '../../shell/router';
import { TakeOverDialog } from './ClassificationDialog';
import styles from './TicketDetail.module.scss';

type Mode = 'reply' | 'note';

export interface IReplyBoxProps {
  detail: ITicketDetail;
  isStaff: boolean;
  /** Called after a reply or note was saved. */
  onSaved: () => void;
  /** Called after a public reply was saved. */
  onReplySent?: (html: string) => void;
  /** Staff chose "Resolved" as the next status: the solution is asked for next. */
  onResolve?: (html: string) => void;
}

/** Statuses that need no further input. "Resolved" is offered too and asks for the solution after the reply. */
export function statusesAfterReply(detail: ITicketDetail, canResolve: boolean): TicketStatus[] {
  return detail.actions.nextStatuses.filter(status =>
    status === 'InProgress' || status === 'Pending' || (canResolve && status === 'Resolved'));
}

interface IDraft { html: string; files: IFileUpload[]; }
const EMPTY: IDraft = { html: '', files: [] };

/**
 * Writes a reply or, for staff, an internal note. A reply can still become a note after typing. A text typed as a note
 * stays a note, so that it never goes to the requester by mistake. Nothing is stored before sending.
 */
export const ReplyBox: React.FC<IReplyBoxProps> = ({ detail, isStaff, onSaved, onReplySent, onResolve }) => {
  const { services, user, role } = useApp();
  const messages = useMessages();
  const { isBusy, run } = useAction();
  const { ticket, actions, replyRecipients } = detail;
  const modes: Mode[] = [...(actions.canReply ? ['reply' as const] : []), ...(isStaff && actions.canAddNote ? ['note' as const] : [])];
  const [wantedMode, setMode] = React.useState<Mode>('reply');
  const mode = modes.indexOf(wantedMode) >= 0 ? wantedMode : modes[0];
  const [drafts, setDrafts] = React.useState<Readonly<Record<Mode, IDraft>>>({ reply: EMPTY, note: EMPTY });
  const { html, files } = drafts[mode ?? 'reply'];
  const change = (part: Partial<IDraft>): void => setDrafts(all => ({ ...all, [mode]: { ...all[mode], ...part } }));
  const isBlank = (draft: IDraft): boolean => !draft.html && draft.files.length === 0;
  /** The reply that was taken along to the note. Unchanged, it goes back with the user. */
  const taken = React.useRef<IDraft | undefined>(undefined);
  const switchTo = (next: Mode): void => {
    if (next === mode) {
      return;
    }
    if (next === 'note' && isBlank(drafts.note) && !isBlank(drafts.reply)) {
      taken.current = drafts.reply;
      setDrafts({ reply: EMPTY, note: drafts.reply });
    } else if (next === 'reply' && taken.current && drafts.note === taken.current && isBlank(drafts.reply)) {
      setDrafts({ reply: drafts.note, note: EMPTY });
    }
    setMode(next);
  };
  const [isUrgent, setIsUrgent] = React.useState(false);
  const [isImportant, setIsImportant] = React.useState(false);
  /** The status that belongs to the reply for which the category is still asked. */
  const [asked, setAsked] = React.useState<{ next?: TicketStatus } | undefined>();
  useUnsavedChanges([drafts.reply, drafts.note].some(draft => !isBlank(draft)));

  const takesOver = mode === 'reply' && replyTakesOver(ticket, { ...user.person, role });
  const statuses = mode === 'reply' && isStaff ? statusesAfterReply(detail, !!onResolve) : [];
  const isEmpty = isBlank({ html, files });

  const send = async (nextStatus?: TicketStatus, classification?: ITicketClassification): Promise<boolean> => {
    const input = { html, files, isUrgent, isImportant };
    const result = await run(
      () => (mode === 'note' ? services.tickets.addNote(ticket.id, input) : services.tickets.reply(ticket.id, { ...input, classification })),
      { success: mode === 'note' ? strings.noteSaved : strings.replySent }
    );
    if (!result) {
      return false;
    }
    if (result.failedFiles.length > 0) {
      messages.show({ kind: 'error', text: format(sharedStrings.filesFailed, result.failedFiles.join(', ')) });
    }
    change(EMPTY);
    setIsUrgent(false);
    setIsImportant(false);
    if (mode === 'reply') {
      onReplySent?.(html);
      if (nextStatus === 'Resolved') {
        onResolve?.(html);
      } else if (nextStatus) {
        // Apart from the reply: if this fails, the reply is not sent a second time.
        await run(() => services.tickets.changeStatus(ticket.id, nextStatus), {
          onError: () => messages.show({ kind: 'warning', text: strings.statusAfterFailed })
        });
      }
    }
    onSaved();
    return true;
  };
  const needsCategory = takesOver && (!ticket.categoryId || !ticket.subCategoryId);
  const submit = (next?: TicketStatus): void => {
    if (isEmpty || isBusy) {
      return;
    }
    if (needsCategory) {
      setAsked({ next });
    } else {
      send(next).catch(() => undefined);
    }
  };

  if (!mode) {
    return <InlineMessage kind="info">{isStaff && detail.primary ? strings.replyLinked : strings.replyClosed}</InlineMessage>;
  }
  const recipients = replyRecipients.length;
  const sendButton = (
    <PrimaryButton disabled={isBusy || isEmpty} onClick={() => submit()} iconProps={{ iconName: mode === 'note' ? 'EditNote' : 'Send' }}
    text={mode === 'note' ? strings.saveNote : recipients > 1 ? format(strings.sendReplyMany, recipients) : strings.sendReply}
    {...(statuses.length > 0 ? {
      split: true, splitButtonAriaLabel: strings.sendOptions,
      menuProps: { items: statuses.map(key => ({ key, text: format(strings.sendAndSet, statusText(key)), onClick: () => submit(key) })) }
    } : {})} />
  );
  return (
    <section className={`${styles.replyBox} ${mode === 'note' ? styles.note : ''}`} aria-labelledby="hd-reply-title" onKeyDown={event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        submit();
      }
    }}>
      <h2 id="hd-reply-title" className={styles.visuallyHidden}>{strings.replyTitle}</h2>
      <div className={styles.composer}>
        <RichTextEditor key={mode} label={mode === 'note' ? strings.noteLabel : strings.replyLabel} value={html} disabled={isBusy} onChange={value => change({ html: value })} minHeight={42} isBare head={modes.length > 1 && (
          <div role="group" aria-label={strings.replyMode} className={styles.modeTabs}>
            {modes.map(key => (
              <button key={key} type="button" aria-pressed={key === mode} disabled={isBusy} onClick={() => switchTo(key)}>{key === 'note' ? strings.modeNote : strings.modeReply}</button>
            ))}
          </div>
        )} />
        <div className={styles.composerBar}>
          <FilePicker label={strings.replyFiles} files={files} onChange={value => change({ files: value })} disabled={isBusy} isBare />
          <Toggle icon="Ringer" label={strings.urgent} isOn={isUrgent} disabled={isBusy} onChange={setIsUrgent} />
          <Toggle icon="Important" label={strings.important} isOn={isImportant} disabled={isBusy} onChange={setIsImportant} />
          <span className={styles.composerSend}><span className={styles.meta}>{mode === 'note' ? strings.noteWarning : strings.sendHint}</span>{sendButton}</span>
        </div>
      </div>
      {mode === 'reply' && recipients > 1 && (
        <InlineMessage kind="warning">{format(strings.replyRecipients, recipients, replyRecipients.map(person => person.name).join(', '))}</InlineMessage>
      )}
      {takesOver && <InlineMessage kind="info">{strings.replyTakesOver}</InlineMessage>}
      {asked && (
        <TakeOverDialog ticket={ticket} confirmText={strings.sendReply} onClose={() => setAsked(undefined)} onConfirm={async classification => {
          setAsked(undefined);
          await send(asked.next, classification);
        }} />
      )}
    </section>
  );
};

/** A mark for the message, as a small button that stays pressed. */
const Toggle: React.FC<{ icon: string; label: string; isOn: boolean; disabled?: boolean; onChange: (isOn: boolean) => void }> = ({ icon, label, isOn, disabled, onChange }) => (
  <button type="button" className={styles.toggle} aria-pressed={isOn} disabled={disabled} title={label} onClick={() => onChange(!isOn)}><Icon iconName={icon} aria-hidden /><span className={styles.toggleText}>{label}</span></button>
);
