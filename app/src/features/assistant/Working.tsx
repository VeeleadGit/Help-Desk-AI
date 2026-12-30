import * as React from 'react';
import type { IAssistantState } from '../../ai/assistant/types';
import { DefaultButton, useAsync } from '../../components';
import { assistantStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';
import styles from './Assistant.module.scss';
import { FromAssistant, Question } from './TurnView';

const CHANGE_MS = 3500;

/** The changing text is for the eye only. A screen reader hears "Working on your question" once. */
export const Working: React.FC<{ working: NonNullable<IAssistantState['working']>; onCancel: () => void }> = ({ working, onCancel }) => {
  const services = useServices();
  const own = useAsync(async () => (await services.configuration.get('assistant_texts')).loading, [services]);
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    const timer = setInterval(() => setStep(value => value + 1), CHANGE_MS);
    return () => clearInterval(timer);
  }, []);
  const texts = !working.usesAi ? [strings.workingSearch] : own.data?.length ? own.data : [strings.loading1, strings.loading2, strings.loading3];
  return (
    <div role="group" aria-label={working.question} tabIndex={-1} className={styles.entry}>
      <Question text={working.question} files={working.files} />
      <FromAssistant>
        <div className={`${styles.reply} ${styles.working}`}>
          <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
          <span aria-hidden="true">{texts[Math.min(step, texts.length - 1)]}</span>
          <DefaultButton text={strings.cancel} onClick={onCancel} />
        </div>
        {working.isSlow && <p role="status">{strings.stillWorking}</p>}
      </FromAssistant>
    </div>
  );
};
