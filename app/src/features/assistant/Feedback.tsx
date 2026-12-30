import * as React from 'react';
import { MAX_COMMENT } from '../../ai/assistant/AssistantController';
import { NOT_HELPFUL_REASONS, type NotHelpfulReason, type Rating, type TurnResult } from '../../ai/assistant/types';
import { DefaultButton, Modal, PrimaryButton, TextInput, useAction } from '../../components';
import { assistantStrings as strings, sharedStrings } from '../../loc';
import { product } from '../../product';
import styles from './Assistant.module.scss';
import { useAssistant } from './useAssistant';

const thanks: Record<Rating, () => string> = {
  solved: () => strings.thanksSolved, not_helpful: () => strings.thanksNotHelpful, reported: () => strings.thanksReported
};

/**
 * The user's verdict. Only a click on "solved" counts as solved.
 * Each button disappears after the click. The focus then goes to the first reason, or back to the answer through `toAnswer`.
 */
export const Feedback: React.FC<{ turnId: string; result: Extract<TurnResult, { kind: 'answer' }>; isNewest: boolean; toAnswer: () => void }> = ({ turnId, result, isNewest, toAnswer }) => {
  const { assistant } = useAssistant();
  const { run, isBusy } = useAction();
  const reasons = React.useRef<HTMLDivElement>(null);
  const isReasonNext = React.useRef(false);
  const [isReporting, setIsReporting] = React.useState(false);
  const [comment, setComment] = React.useState('');
  const { rating, reason, response } = result;
  React.useEffect(() => {
    if (isReasonNext.current && reasons.current) {
      isReasonNext.current = false;
      reasons.current.querySelector('button')?.focus();
    }
  }, [rating]);
  // No `disabled` while busy: a button that is switched off loses the focus, and `run` ignores a second click anyway.
  const rate = (value: Rating, why?: NotHelpfulReason): Promise<unknown> => run(() => assistant.rate(turnId, value, why));
  const report = (): Promise<unknown> => run(() => assistant.rate(turnId, 'reported', undefined, comment), { onSuccess: () => setIsReporting(false) });
  return (
    <div className={styles.feedback}>
      {rating && <p role="status">{thanks[rating]()}</p>}
      {!rating && isNewest && response.show_resolution_buttons && (
        <div role="group" aria-label={strings.helpfulQuestion} className={styles.buttons}>
          <span>{strings.helpfulQuestion}</span>
          <DefaultButton text={strings.solved} onClick={() => { toAnswer(); return rate('solved'); }} />
          <DefaultButton text={strings.notHelpful} onClick={() => { isReasonNext.current = true; return rate('not_helpful'); }} />
        </div>
      )}
      {rating === 'not_helpful' && isNewest && !reason && (
        <div ref={reasons} role="group" aria-label={strings.whyNot} className={styles.buttons}>
          <span>{strings.whyNot}</span>
          {NOT_HELPFUL_REASONS.map(item => (
            <DefaultButton key={item} text={strings[`reason_${item}` as const]} onClick={() => { toAnswer(); return rate('not_helpful', item); }} />
          ))}
        </div>
      )}
      {rating !== 'reported' && <button type="button" className={styles.link}
        // The dialog returns the focus to where it was; the button is gone after a report.
        onClick={() => { toAnswer(); setIsReporting(true); }}>{strings.report}</button>}
      <Modal title={strings.reportTitle} text={strings.reportText} isOpen={isReporting} onClose={() => setIsReporting(false)} isBusy={isBusy} size="small" footer={
        <>
          <PrimaryButton text={strings.reportConfirm} disabled={isBusy} onClick={report} />
          <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={() => setIsReporting(false)} />
        </>
      }>
        <TextInput label={strings.reportComment} hint={strings.reportCommentHint} value={comment} onChange={setComment} maxLength={MAX_COMMENT} isMultiline rows={3} />
        <p>
          {strings.reportSupport}{' '}
          <a href={product.publisher.supportUrl} target="_blank" rel="noopener noreferrer" data-interception="off">
            {strings.reportSupportLink}<span className={styles.visuallyHidden}> {sharedStrings.opensInNewTab}</span>
          </a>
        </p>
      </Modal>
    </div>
  );
};
