import * as React from 'react';
import { DefaultButton, formatDateTime, Modal, PrimaryButton, TextInput, useAction } from '../../components';
import { assistantStrings as strings, format, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Assistant.module.scss';
import { useAssistant } from './useAssistant';

/** Every supervisor can hide the AI at once, also one who is not a site owner and has no "AI and Azure" page. */
export const PauseCommand: React.FC = () => {
  const { role } = useApp();
  const { assistant, state: { access } } = useAssistant();
  const { run, isBusy } = useAction();
  const [isOpen, setIsOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const isPaused = access.mode === 'search' && access.reason === 'paused';
  if (role !== 'supervisor' || (!isPaused && access.mode !== 'ai')) {
    return null;
  }
  const pause = isPaused ? access.pause : undefined;
  return (
    <div className={styles.pause}>
      {pause?.by && pause.at && <p className={styles.meta}>{format(strings.pausedDetails, pause.by, formatDateTime(pause.at))} {pause.reason && format(strings.pausedReason, pause.reason)}</p>}
      {isPaused ? (
        <button type="button" className={styles.link} aria-disabled={isBusy} onClick={() => run(() => assistant.setPaused(false), { success: strings.resumeDone })}>{strings.resume}</button>
      ) : (
        <button type="button" className={styles.link} onClick={() => setIsOpen(true)}>{strings.pause}</button>
      )}
      <Modal title={strings.pauseTitle} text={strings.pauseText} isOpen={isOpen} onClose={() => setIsOpen(false)} isBusy={isBusy} size="small" footer={
        <>
          <PrimaryButton text={strings.pause} disabled={isBusy} onClick={() => run(() => assistant.setPaused(true, reason), {
            success: strings.pauseDone, onSuccess: () => { setIsOpen(false); setReason(''); }
          })} />
          <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={() => setIsOpen(false)} />
        </>
      }>
        <TextInput label={strings.pauseReasonLabel} value={reason} onChange={setReason} maxLength={200} />
      </Modal>
    </div>
  );
};
