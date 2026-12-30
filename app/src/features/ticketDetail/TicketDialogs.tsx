import * as React from 'react';
import { DefaultButton, ErrorMessage, Modal, PrimaryButton, RichTextEditor, TextInput } from '../../components';
import type { IPerson, ITicket } from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';
import { AgentSelect } from './AgentSelect';
import { useDialogAction } from './useDialogAction';

/** Assigns or reassigns. The dialog waits for `onConfirm` and shows its error. */
export const AssignDialog: React.FC<{
  title: string;
  text?: string;
  current?: IPerson;
  confirmText?: string;
  /** Shown instead of the choice, for example while the dialog waits for a number. Another dialog would lose the focus. */
  placeholder?: React.ReactNode;
  onClose: () => void;
  onConfirm: (agent: IPerson) => Promise<unknown>;
}> = ({ title, text, current, confirmText, placeholder, onClose, onConfirm }) => {
  const { isBusy, error, run } = useDialogAction();
  const [agent, setAgent] = React.useState<IPerson | undefined>();
  return (
    <Modal title={title} text={text ?? (current && format(strings.assignCurrent, current.name))} isOpen onClose={onClose} isBusy={isBusy} size="small" footer={!placeholder && (
      <>
        <PrimaryButton text={confirmText ?? (current ? strings.reassign : strings.assignButton)} disabled={!agent || isBusy} onClick={() => agent && run(() => onConfirm(agent))} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    )}>
      {error && <ErrorMessage error={error} />}
      {placeholder || <AgentSelect value={agent} onChange={setAgent} exclude={current} disabled={isBusy} />}
    </Modal>
  );
};

/** Escalate and Reopen: an optional reason, kept as an internal note. */
export const ReasonDialog: React.FC<{
  title: string;
  text: string;
  confirmText: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<unknown>;
}> = ({ title, text, confirmText, onClose, onConfirm }) => {
  const { isBusy, error, run } = useDialogAction();
  const [reason, setReason] = React.useState('');
  return (
    <Modal title={title} text={text} isOpen onClose={onClose} isBusy={isBusy} size="small" footer={
      <>
        <PrimaryButton text={confirmText} disabled={isBusy} onClick={() => run(() => onConfirm(reason))} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      <TextInput label={strings.reasonLabel} hint={strings.reasonHintStaff} isMultiline rows={3} maxLength={1000} value={reason} onChange={setReason} disabled={isBusy} />
    </Modal>
  );
};

/** Asks for the solution. It is stored on the ticket, and shown to the requester. */
export const ResolveDialog: React.FC<{
  ticket: ITicket;
  linkedCount: number;
  /** Text of a reply that was just sent. */
  initialHtml?: string;
  onClose: () => void;
  onResolved: () => void;
}> = ({ ticket, linkedCount, initialHtml = '', onClose, onResolved }) => {
  const services = useServices();
  const { isBusy, error, run } = useDialogAction();
  const [html, setHtml] = React.useState(initialHtml);
  return (
    <Modal title={format(strings.resolveTitle, ticket.number)} text={linkedCount > 0 ? format(strings.resolveMany, linkedCount) : undefined}
      isOpen onClose={onClose} isBusy={isBusy} footer={
        <>
          <PrimaryButton text={strings.resolve} disabled={!html || isBusy} onClick={() => run(
            () => services.tickets.resolve(ticket.id, { resolutionHtml: html, createKnowledgeDraft: false }),
            { onSuccess: onResolved }
          )} />
          <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
        </>
      }>
      {error && <ErrorMessage error={error} />}
      <RichTextEditor label={strings.resolveLabel} hint={strings.resolveHint} isRequired value={html} onChange={setHtml} disabled={isBusy} />
    </Modal>
  );
};
