import { TextField } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, IconButton, PrimaryButton } from './Buttons';
import { sharedStrings } from '../loc';
import { isEmptyHtml, sanitizeHtml, sanitizeWithReport } from '../services/sanitizeHtml';
import styles from './components.module.scss';
import { FormField, type IFieldProps } from './Forms';

/**
 * Shows stored HTML. The only place in the app that writes HTML to the page; the text always passes the allow-list.
 * Pictures from other websites are hidden, because loading them tells that website who reads the ticket.
 */
export const RichText: React.FC<{ html: string; className?: string; basicOnly?: boolean }> = ({ html, className, basicOnly }) => {
  const result = React.useMemo(() => sanitizeWithReport(html, { basicOnly, imageOrigin: window.location.origin }), [html, basicOnly]);
  return (
    <div className={className}>
      {result.removedImages && <p className={styles.fieldHint}>{sharedStrings.remoteImagesHidden}</p>}
      {/* eslint-disable-next-line no-restricted-syntax -- the one place where clean HTML is shown */}
      <div className={styles.richText} dangerouslySetInnerHTML={{ __html: result.html }} />
    </div>
  );
};

const HEADING = 'formatBlock';

interface ICommand {
  name: string;
  icon: string;
  label: string;
  /** The button shows whether it is on. */
  isToggle: boolean;
}

export interface IRichTextEditorProps extends IFieldProps {
  value: string;
  /** Receives sanitised HTML, or an empty text when nothing visible is left. */
  onChange: (html: string) => void;
  minHeight?: number;
  /** Offers a heading, for longer texts such as articles. */
  hasHeadings?: boolean;
  /** Stands before the tools, in the same line. */
  head?: React.ReactNode;
}

/** Small editor: bold, italic, underline, lists and links. */
export const RichTextEditor: React.FC<IRichTextEditorProps> = ({ value, onChange, minHeight = 120, hasHeadings, head, ...field }) => {
  const editor = React.useRef<HTMLDivElement>(null);
  const lastValue = React.useRef<string | undefined>(undefined);
  const savedRange = React.useRef<Range | undefined>(undefined);
  const [active, setActive] = React.useState<Record<string, boolean>>({});
  const [linkAddress, setLinkAddress] = React.useState<string | undefined>();
  const [linkError, setLinkError] = React.useState('');

  React.useEffect(() => {
    // Write to the page only when the value comes from outside, so that the cursor stays where it is.
    if (editor.current && value !== lastValue.current) {
      editor.current.innerHTML = sanitizeHtml(value, { imageOrigin: window.location.origin });
      lastValue.current = value;
    }
  }, [value]);

  const commands: ICommand[] = [
    ...(hasHeadings ? [{ name: HEADING, icon: 'Header2', label: sharedStrings.editorHeading, isToggle: true }] : []),
    { name: 'bold', icon: 'Bold', label: sharedStrings.editorBold, isToggle: true },
    { name: 'italic', icon: 'Italic', label: sharedStrings.editorItalic, isToggle: true },
    { name: 'underline', icon: 'Underline', label: sharedStrings.editorUnderline, isToggle: true },
    { name: 'insertUnorderedList', icon: 'BulletedList', label: sharedStrings.editorBulletList, isToggle: true },
    { name: 'insertOrderedList', icon: 'NumberedList', label: sharedStrings.editorNumberList, isToggle: true },
    { name: 'removeFormat', icon: 'ClearFormatting', label: sharedStrings.editorClear, isToggle: false }
  ];

  const report = (): void => {
    if (editor.current) {
      const html = sanitizeHtml(editor.current.innerHTML, { imageOrigin: window.location.origin });
      const next = isEmptyHtml(html) ? '' : html;
      if (next !== lastValue.current) {
        lastValue.current = next;
        onChange(next);
      }
    }
  };
  const updateActive = (): void => {
    const next: Record<string, boolean> = {};
    commands.filter(command => command.isToggle).forEach(command => {
      try {
        next[command.name] = command.name === HEADING
          ? document.queryCommandValue(HEADING).toLowerCase() === 'h2'
          : document.queryCommandState(command.name);
      } catch {
        next[command.name] = false;
      }
    });
    setActive(next);
  };
  const execute = (name: string, argument?: string): void => {
    editor.current?.focus();
    // Marked as deprecated, but every supported browser has it and there is no replacement without a large library.
    document.execCommand(name, false, argument);
    report();
    updateActive();
  };
  const toggleHeading = (): void => {
    editor.current?.focus();
    // A heading cannot stand inside a list, so the line leaves the list first.
    const node = window.getSelection()?.anchorNode;
    const list = (node instanceof Element ? node : node?.parentElement)?.closest('ol, ul');
    if (list && editor.current?.contains(list)) {
      execute(list.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList');
    }
    execute(HEADING, active[HEADING] && !list ? 'p' : 'h2');
  };
  const openLink = (): void => {
    const selection = window.getSelection();
    savedRange.current = selection && selection.rangeCount > 0 && editor.current?.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange()
      : undefined;
    setLinkError('');
    setLinkAddress('https://');
  };
  const insertLink = (): void => {
    const address = (linkAddress ?? '').trim();
    let isValid = false;
    try {
      isValid = new URL(address).protocol === 'https:' && address.length > 8;
    } catch {
      isValid = false;
    }
    if (!isValid) {
      setLinkError(sharedStrings.editorLinkInvalid);
      return;
    }
    editor.current?.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
    if (savedRange.current && !savedRange.current.collapsed) {
      execute('createLink', address);
    } else {
      const link = document.createElement('a');
      link.href = address;
      link.textContent = address;
      execute('insertHTML', link.outerHTML);
    }
    setLinkAddress(undefined);
  };

  return (
    <FormField {...field}>
      {({ id, labelId, describedBy, isInvalid }) => (
        <div className={styles.editor}>
          <div className={head ? styles.editorHead : undefined}>
          {head}
          <div role="toolbar" aria-label={sharedStrings.editorToolbar} aria-controls={id} className={styles.editorToolbar}>
            {commands.map(command => (
              <IconButton key={command.name} iconProps={{ iconName: command.icon }} title={command.label} ariaLabel={command.label}
                toggle={command.isToggle} checked={command.isToggle ? !!active[command.name] : undefined} disabled={field.disabled}
                onMouseDown={event => event.preventDefault()} onClick={() => (command.name === HEADING ? toggleHeading() : execute(command.name))} />
            ))}
            <IconButton iconProps={{ iconName: 'Link' }} title={sharedStrings.editorLink} ariaLabel={sharedStrings.editorLink}
              aria-expanded={linkAddress !== undefined} disabled={field.disabled} onMouseDown={event => event.preventDefault()} onClick={openLink} />
          </div>
          </div>
          {linkAddress !== undefined && (
            <div className={styles.editorLink} onKeyDown={event => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setLinkAddress(undefined);
                editor.current?.focus();
              } else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
                event.preventDefault();
                insertLink();
              }
            }}>
              <TextField label={sharedStrings.editorLinkAddress} value={linkAddress} errorMessage={linkError} autoFocus
                onChange={(_event, text) => setLinkAddress(text ?? '')} />
              <PrimaryButton text={sharedStrings.add} onClick={insertLink} />
              <DefaultButton text={sharedStrings.cancel} onClick={() => setLinkAddress(undefined)} />
            </div>
          )}
          <div
            ref={editor}
            id={id}
            role="textbox"
            aria-multiline="true"
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={isInvalid}
            aria-required={field.isRequired}
            aria-disabled={field.disabled}
            contentEditable={!field.disabled}
            suppressContentEditableWarning
            className={`${styles.editorBody} ${styles.richText}`}
            style={{ minHeight }}
            onInput={report}
            onBlur={report}
            onKeyUp={updateActive}
            onMouseUp={updateActive}
            onPaste={event => {
              const html = event.clipboardData.getData('text/html');
              if (html) {
                event.preventDefault();
                execute('insertHTML', sanitizeHtml(html, { imageOrigin: window.location.origin }));
              }
            }}
            onDrop={event => {
              // Dropped content would skip the allow-list until the next change.
              if (event.dataTransfer.types.indexOf('text/html') >= 0) {
                event.preventDefault();
                execute('insertText', event.dataTransfer.getData('text/plain'));
              }
            }}
          />
        </div>
      )}
    </FormField>
  );
};
