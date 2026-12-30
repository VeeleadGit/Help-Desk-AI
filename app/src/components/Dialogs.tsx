import { Dialog, DialogFooter, DialogType, Icon, Modal as FluentModal } from '@fluentui/react';
import * as React from 'react';
import { sharedStrings } from '../loc';
import { DefaultButton, IconButton, PrimaryButton } from './Buttons';
import { Tile } from './Cards';
import styles from './components.module.scss';

export interface IModalProps {
  title: string;
  /** Short explanation; read together with the title. */
  text?: string;
  isOpen: boolean;
  onClose: () => void;
  /** Buttons. The main button comes first. */
  footer?: React.ReactNode;
  size?: 'small' | 'medium' | 'large';
  /** While true, neither Escape nor the background closes the dialog. */
  isBusy?: boolean;
  children?: React.ReactNode;
}

const widths = { small: 440, medium: 640, large: 960 };

/** Marks the control that takes the focus first, for example `Cancel` in a question about deleting. */
export const FIRST_FOCUS: { 'data-hd-first': string } = { 'data-hd-first': 'true' };

/** The marked control, otherwise the first field, otherwise the first button at the end. Never "Close" in the corner. */
function firstControl(dialog: HTMLElement): HTMLElement | null {
  const find = (selector: string): HTMLElement | undefined =>
    Array.from(dialog.querySelectorAll<HTMLElement>(selector)).find(element => !element.closest('[aria-hidden="true"]'));
  return find('[data-hd-first]')
    ?? find('input:not([disabled]):not([type="hidden"]):not([type="file"]), textarea:not([disabled]), select:not([disabled]), [role="combobox"]:not([aria-disabled="true"]), [contenteditable="true"]')
    ?? find('.ms-Dialog-actions button:not([disabled])')
    ?? null;
}

/** Dialog with focus trap, Escape key and focus return, from Fluent UI. A click beside it does not close it. */
export const Modal: React.FC<IModalProps> = ({ title, text, isOpen, onClose, footer, size = 'medium', isBusy, children }) => (
  <Dialog
    hidden={!isOpen}
    onDismiss={() => {
      if (!isBusy) {
        onClose();
      }
    }}
    dialogContentProps={{ type: DialogType.normal, title, subText: text, showCloseButton: true, closeButtonAriaLabel: sharedStrings.close }}
    modalProps={{ isBlocking: true, isAlert: false, focusTrapZoneProps: { firstFocusableTarget: firstControl } }}
    // "min" keeps the dialog usable at 400% zoom.
    minWidth={`min(${widths[size]}px, 94vw)`}
    maxWidth={`min(${widths[size]}px, 94vw)`}
  >
    {children}
    {footer && <DialogFooter><div className={styles.dialogButtons}>{footer}</div></DialogFooter>}
  </Dialog>
);

/**
 * Large window for a task with several parts, such as a setup: title and buttons stay in place, the middle scrolls.
 * With `steps` the numbers under the title show where the person is.
 */
export const TaskDialog: React.FC<{
  title: string;
  text?: React.ReactNode;
  icon: string;
  isOpen: boolean;
  onClose: () => void;
  /** While true, the window cannot be closed. */
  isBusy?: boolean;
  steps?: readonly { key: string; title: string; isDone?: boolean }[];
  current?: string;
  /** Opens a finished step again. */
  onStep?: (key: string) => void;
  /** Left of the buttons: what happens next, or how far it is. */
  status?: React.ReactNode;
  buttons: React.ReactNode;
  children?: React.ReactNode;
}> = ({ title, text, icon, isOpen, onClose, isBusy, steps, current, onStep, status, buttons, children }) => {
  const id = `hd-task-${React.useId().replace(/:/g, '')}`;
  const body = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // Every step starts at its beginning.
    if (body.current) {
      body.current.scrollTop = 0;
    }
  }, [current]);
  const close = (): void => {
    if (!isBusy) {
      onClose();
    }
  };
  return (
    <FluentModal isOpen={isOpen} isBlocking isAlert={false} onDismiss={close} titleAriaId={id} subtitleAriaId={`${id}-text`}
      containerClassName={styles.task} scrollableContentClassName={styles.taskFrame} focusTrapZoneProps={{ firstFocusableTarget: `#${id}` }}>
      <header className={styles.taskHeader}>
        <Tile icon={icon} />
        <div className={styles.taskTitle}>
          <h1 id={id} tabIndex={-1}>{title}</h1>
          {text && <div id={`${id}-text`} className={styles.caption}>{text}</div>}
        </div>
        <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel={sharedStrings.close} disabled={isBusy} onClick={close} />
      </header>
      {steps && (
        <ol className={styles.taskSteps}>
          {steps.map((step, index) => (
            <li key={step.key} aria-current={step.key === current ? 'step' : undefined}
              className={step.key === current ? styles.taskStepCurrent : step.isDone ? styles.taskStepDone : undefined}>
              <span aria-hidden="true">{step.isDone && step.key !== current ? <Icon iconName="CheckMark" /> : index + 1}</span>
              {onStep && step.isDone && step.key !== current ? <button type="button" onClick={() => onStep(step.key)}>{step.title}</button> : step.title}
              {step.isDone && <span className={styles.visuallyHidden}> ({sharedStrings.done})</span>}
            </li>
          ))}
        </ol>
      )}
      {/* The keyboard must be able to scroll a text without any control in it. */}
      <div ref={body} className={styles.taskBody} tabIndex={0} role="group" aria-labelledby={id} data-is-scrollable="true">{children}</div>
      <footer className={styles.taskFooter}>
        <div className={styles.taskStatus}>{status}</div>
        <div className={styles.dialogButtons}>{buttons}</div>
      </footer>
    </FluentModal>
  );
};

export interface IConfirmOptions {
  title: string;
  text: React.ReactNode;
  confirmText: string;
  cancelText?: string;
  /** Marks steps that cannot be undone. */
  isDanger?: boolean;
}

export const ConfirmDialog: React.FC<IConfirmOptions & { isOpen: boolean; isBusy?: boolean; onConfirm: () => void; onCancel: () => void }> = props => (
  <Modal
    title={props.title}
    isOpen={props.isOpen}
    onClose={props.onCancel}
    isBusy={props.isBusy}
    size="small"
    footer={
      <>
        <PrimaryButton {...(props.isDanger ? {} : FIRST_FOCUS)} text={props.confirmText} onClick={props.onConfirm} disabled={props.isBusy} className={props.isDanger ? styles.dangerButton : undefined} />
        <DefaultButton {...(props.isDanger ? FIRST_FOCUS : {})} text={props.cancelText ?? sharedStrings.cancel} onClick={props.onCancel} disabled={props.isBusy} />
      </>
    }
  >
    <div>{props.text}</div>
  </Modal>
);

type Confirm = (options: IConfirmOptions) => Promise<boolean>;
const ConfirmContext = React.createContext<Confirm | undefined>(undefined);
const DismissContext = React.createContext<() => void>(() => undefined);

export const ConfirmProvider: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const [question, setQuestion] = React.useState<(IConfirmOptions & { answer: (value: boolean) => void }) | undefined>();
  const confirm = React.useCallback<Confirm>(options => new Promise(resolve => {
    setQuestion(previous => {
      previous?.answer(false);
      return { ...options, answer: resolve };
    });
  }), []);
  const finish = (value: boolean): void => {
    question?.answer(value);
    setQuestion(undefined);
  };
  const dismiss = React.useCallback(() => setQuestion(previous => {
    previous?.answer(false);
    return undefined;
  }), []);
  return (
    <ConfirmContext.Provider value={confirm}>
      <DismissContext.Provider value={dismiss}>{children}</DismissContext.Provider>
      {question && <ConfirmDialog {...question} isOpen onConfirm={() => finish(true)} onCancel={() => finish(false)} />}
    </ConfirmContext.Provider>
  );
};

/** Closes an open question with "Cancel". The shell calls it when another page opens, for example with "Back". */
export function useDismissQuestion(): () => void {
  return React.useContext(DismissContext);
}

/** `if (await confirm({ title, text, confirmText })) { ... }` */
export function useConfirm(): Confirm {
  const confirm = React.useContext(ConfirmContext);
  if (!confirm) {
    throw new Error('useConfirm needs a ConfirmProvider around it.');
  }
  return confirm;
}
