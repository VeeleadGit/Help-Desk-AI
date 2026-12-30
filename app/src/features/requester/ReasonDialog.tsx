import * as React from 'react';
import type { ITicket } from '../../domain';
import { DefaultButton, ErrorMessage, Modal, PrimaryButton, TextInput } from '../../components';
import { format, requesterStrings, sharedStrings } from '../../loc';
import { useServices } from '../../shell/context';
import { useDialogAction } from '../ticketDetail/useDialogAction';
import { isAppliedLater } from './ticketNotices';

const REASON_MAX_LENGTH = 1000;

export interface ITicketDialogProps {
  ticket: ITicket;
  onClose: () => void;
  /** The ticket was changed. */
  onDone: (ticket: ITicket) => void;
}

/** Reopen or escalate: both need a short reason, which staff read in the conversation. */
export const ReasonDialog: React.FC<ITicketDialogProps & { kind: 'reopen' | 'escalate' }> = ({ kind, ticket, onClose, onDone }) => {
  const { tickets } = useServices();
  const { isBusy, error, run } = useDialogAction();
  const [reason, setReason] = React.useState('');
  const [isMissing, setIsMissing] = React.useState(false);
  const isReopen = kind === 'reopen';
  const doneText = isAppliedLater(ticket) ? requesterStrings.sentNotApplied : isReopen ? requesterStrings.reopenDone : requesterStrings.escalateDone;

  const send = (): void => {
    if (!reason.trim()) {
      setIsMissing(true);
      return;
    }
    run(() => (isReopen ? tickets.reopen(ticket.id, reason) : tickets.escalate(ticket.id, reason)), {
      success: format(doneText, ticket.number), onSuccess: onDone
    }).catch(() => undefined);
  };

  return (
    <Modal isOpen isBusy={isBusy} onClose={onClose}
      title={format(isReopen ? requesterStrings.reopenTitle : requesterStrings.escalateTitle, ticket.number)}
      text={isReopen ? requesterStrings.reopenText : requesterStrings.escalateText}
      footer={
        <>
          <PrimaryButton text={isReopen ? requesterStrings.reopen : requesterStrings.escalate} disabled={isBusy} onClick={send} />
          <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
        </>
      }>
      {error && <ErrorMessage error={error} />}
      <TextInput label={isReopen ? requesterStrings.reopenReason : requesterStrings.escalateReason} isRequired isMultiline rows={4}
        maxLength={REASON_MAX_LENGTH} value={reason} disabled={isBusy} error={isMissing ? requesterStrings.reasonRequired : undefined}
        onChange={value => {
          setReason(value);
          setIsMissing(false);
        }} />
    </Modal>
  );
};
