import { ChoiceGroup } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, ErrorMessage, Modal, PrimaryButton, TextInput } from '../../components';
import { format, requesterStrings, sharedStrings } from '../../loc';
import { useServices } from '../../shell/context';
import { useDialogAction } from '../ticketDetail/useDialogAction';
import type { ITicketDialogProps } from './ReasonDialog';
import { isAppliedLater } from './ticketNotices';

const SCORES = [5, 4, 3, 2, 1] as const;
const NONE = 'none';
const COMMENT_MAX_LENGTH = 1000;

/** Confirms the solution and closes the ticket, or changes the rating later. Score and comment are optional. */
export const FeedbackDialog: React.FC<ITicketDialogProps & { isClosing: boolean }> = ({ isClosing, ticket, onClose, onDone }) => {
  const { tickets } = useServices();
  const { isBusy, error, run } = useDialogAction();
  const [score, setScore] = React.useState(ticket.satisfactionScore);
  const [comment, setComment] = React.useState(ticket.satisfactionComment);
  const [isMissing, setIsMissing] = React.useState(false);
  // An answer cannot be taken back, so "no rating" is offered only while there is none.
  const options = [
    ...SCORES.map(value => ({ key: String(value), text: requesterStrings[`score${value}` as const] })),
    ...(ticket.satisfactionScore ? [] : [{ key: NONE, text: requesterStrings.scoreNone }])
  ];

  const send = (): void => {
    if (!isClosing && score === undefined && !comment.trim()) {
      setIsMissing(true);
      return;
    }
    const feedback = { score, comment };
    const doneText = !isClosing ? requesterStrings.rateDone : isAppliedLater(ticket) ? requesterStrings.sentNotApplied : requesterStrings.closeDone;
    run(() => (isClosing ? tickets.close(ticket.id, feedback) : tickets.rate(ticket.id, feedback)), {
      success: format(doneText, ticket.number), onSuccess: onDone
    }).catch(() => undefined);
  };

  return (
    <Modal isOpen isBusy={isBusy} onClose={onClose} size="small"
      title={format(isClosing ? requesterStrings.closeTitle : requesterStrings.rateTitle, ticket.number)}
      text={isClosing ? requesterStrings.closeText : requesterStrings.rateText}
      footer={
        <>
          <PrimaryButton text={isClosing ? requesterStrings.closeButton : requesterStrings.rateButton} disabled={isBusy} onClick={send} />
          <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
        </>
      }>
      {error && <ErrorMessage error={error} />}
      <ChoiceGroup label={requesterStrings.scoreLabel} options={options} selectedKey={score === undefined ? NONE : String(score)} disabled={isBusy}
        onChange={(_event, option) => {
          setScore(!option || option.key === NONE ? undefined : Number(option.key));
          setIsMissing(false);
        }} />
      <TextInput label={requesterStrings.commentLabel} isMultiline rows={3} maxLength={COMMENT_MAX_LENGTH} value={comment} disabled={isBusy}
        error={isMissing ? requesterStrings.scoreRequired : undefined}
        onChange={value => {
          setComment(value);
          setIsMissing(false);
        }} />
    </Modal>
  );
};
