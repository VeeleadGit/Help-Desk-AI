import * as React from 'react';
import { ASK_LIMITS, checkQuestion } from '../../ai/askRequest';
import { FILE_ACCEPT, FILE_LIMITS, type FileError } from '../../ai/attachments';
import { FormField, IconButton, InlineMessage, PrimaryButton } from '../../components';
import { assistantStrings as strings, format, plural } from '../../loc';
import { findSmallTalk } from '../../rules';
import styles from './Assistant.module.scss';
import { FileList } from './FileList';
import { usePanelFocus } from './panelFocus';
import { useAssistant } from './useAssistant';

const SHOW_LEFT = 200;
const tooLong = (count: number): string => format(count === 1 ? strings.tooLongByOne : strings.tooLong, count, ASK_LIMITS.maxQuestion);

/** Never cuts what the user typed: a text that is too long stays, with a hint. */
export const QuestionBox: React.FC<{
  children?: React.ReactNode;
  /** Called when the question was not sent, because the user has to see the notice first. */
  onNoticeNeeded?: () => void;
}> = ({ children, onNoticeNeeded }) => {
  const { assistant, state } = useAssistant();
  const { text, working, access, files, canAttach } = state;
  const focus = usePanelFocus();
  const [isTried, setIsTried] = React.useState(false);
  const [refused, setRefused] = React.useState<FileError[]>([]);
  const [isOver, setIsOver] = React.useState(false);
  const picker = React.useRef<HTMLInputElement>(null);
  const add = (list: globalThis.FileList | null | undefined): void => {
    const chosen = Array.from(list ?? []);
    if (chosen.length > 0) {
      assistant.addFiles(chosen).then(setRefused).catch(() => undefined);
    }
  };
  const isSearch = access.mode === 'search';
  const { length } = text.trim();
  // A screenshot alone is a question too.
  const isFilesOnly = canAttach && files.length > 0 && length === 0;
  const problem = isFilesOnly || findSmallTalk(text) ? undefined : checkQuestion(text);
  const error = problem === 'too_long' ? tooLong(length - ASK_LIMITS.maxQuestion)
    : problem === 'too_short' && isTried ? strings.tooShort : undefined;
  const left = ASK_LIMITS.maxQuestion - length;
  const send = (isButton: boolean): void => {
    if (problem) {
      setIsTried(true);
      focus.toBox();
      return;
    }
    setIsTried(false);
    setRefused([]);
    if (isFilesOnly) {
      assistant.setText(strings.fileQuestion);
    }
    if (isButton) {
      focus.follow();
    }
    // Only afterwards is it certain: a fast user asks before the app knows whether AI is on.
    assistant.ask().then(() => {
      const now = assistant.getState();
      if (now.access.mode === 'ai' && now.isNoticeNeeded) {
        onNoticeNeeded?.();
      }
    }).catch(() => undefined);
  };
  return (
    <form onSubmit={event => {
      event.preventDefault();
      send(true);
    }}>
      <FormField label={isSearch ? strings.questionLabelSearch : strings.questionLabel} error={error}
        hint={!error && left <= SHOW_LEFT ? plural(left, strings.characterLeft, strings.charactersLeft) : strings.questionHint}>
        {({ id, describedBy, isInvalid }) => (
          <div className={`${styles.box} ${isOver ? styles.boxOver : ''} ${left <= SHOW_LEFT ? styles.boxCount : ''}`} {...(canAttach ? {
            onDragOver: (event: React.DragEvent) => {
              event.preventDefault();
              setIsOver(true);
            },
            onDragLeave: () => setIsOver(false),
            onDrop: (event: React.DragEvent) => {
              event.preventDefault();
              setIsOver(false);
              add(event.dataTransfer.files);
            }
          } : {})}>
            {canAttach && files.length > 0 && <FileList files={files} onRemove={file => { assistant.removeFile(file.id); focus.toBox(); }} />}
            <textarea ref={focus.setBox} data-first-focus id={id} className={styles.input} rows={2} value={text} aria-invalid={isInvalid} aria-describedby={describedBy}
              placeholder={isOver ? strings.dropFiles : strings.questionPlaceholder}
              onChange={event => assistant.setText(event.target.value)}
              onPaste={event => {
                // A copied screenshot. Text that was copied from Word brings a picture of itself, and there the text is meant.
                if (canAttach && event.clipboardData.files.length > 0 && !event.clipboardData.getData('text/plain')) {
                  event.preventDefault();
                  add(event.clipboardData.files);
                }
              }}
              onKeyDown={event => {
                // During the input of Chinese, Japanese or Korean text, Enter chooses a word.
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send(false);
                }
              }} />
            <div className={styles.bar}>
              {canAttach && (
                <>
                  <input ref={picker} type="file" multiple hidden accept={FILE_ACCEPT} onChange={event => {
                    add(event.target.files);
                    event.target.value = '';
                  }} />
                  <IconButton className={styles.attach} iconProps={{ iconName: 'Attach' }} ariaLabel={strings.attach} disabled={files.length >= FILE_LIMITS.maxFiles}
                    title={`${strings.attach}. ${format(strings.attachHint, FILE_LIMITS.maxFiles)}`} onClick={() => picker.current?.click()} />
                </>
              )}
              {/* For the eye: a screen reader gets the same words from the hint of the field. */}
              <span className={styles.keys} aria-hidden="true">{strings.questionHint}</span>
              {children}
              <PrimaryButton type="submit" iconProps={{ iconName: isSearch ? 'Search' : 'Send' }} text={isSearch ? strings.sendSearch : strings.send} disabled={!!working} />
            </div>
          </div>
        )}
      </FormField>
      {refused.length > 0 && (
        <InlineMessage kind="warning" onDismiss={() => setRefused([])}>
          {refused.map(({ problem: reason, fileName }, index) => <div key={index}>{format(strings[`fileProblem_${reason}` as const], fileName, FILE_LIMITS.maxFiles)}</div>)}
        </InlineMessage>
      )}
    </form>
  );
};
