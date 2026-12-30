import * as React from 'react';
import { DefaultButton, PrimaryButton } from '../../components';
import type { INotice } from '../../ai/assistant/types';
import { assistantStrings as strings, plural } from '../../loc';
import styles from './Assistant.module.scss';

/** What happens with a question. Shown before the first one, and at any time through "About this assistant". */
export const NoticeCard: React.FC<{ notice: INotice; onConfirm?: () => void; onDecline?: () => void }> = ({ notice, onConfirm, onDecline }) => {
  const title = React.useRef<HTMLHeadingElement>(null);
  const isQuestion = !!onConfirm;
  React.useEffect(() => {
    // The notice can take the place of the focused question box.
    if (isQuestion && document.activeElement === document.body) {
      title.current?.focus();
    }
  }, [isQuestion]);
  return (
    <section className={styles.notice} aria-labelledby="hd-ai-notice">
      <h2 ref={title} id="hd-ai-notice" tabIndex={-1} data-first-focus={isQuestion || undefined}>{strings.noticeTitle}</h2>
      <ul>
        <li><strong>{strings.noticeCheck}</strong></li>
        <li><strong>{strings.noticeNoSecrets}</strong></li>
        <li>{strings.noticeSent}</li>
        {notice.takesFiles && <li>{strings.noticeFiles}</li>}
        <li>{strings[`noticeArea_${notice.area}` as const]} {strings.noticeAbuse}</li>
        <li>{strings.noticeRights}</li>
        <li>{notice.storesQuestions ? plural(notice.storeDays, strings.noticeStoredOneDay, strings.noticeStored) : strings.noticeNotStored}</li>
      </ul>
      {onConfirm && (
        <div className={styles.buttons}>
          <PrimaryButton text={strings.noticeConfirm} onClick={onConfirm} />
          <DefaultButton text={strings.noticeDecline} onClick={onDecline} />
        </div>
      )}
    </section>
  );
};
