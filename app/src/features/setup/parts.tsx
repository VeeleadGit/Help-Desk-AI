import { Link, ProgressIndicator } from '@fluentui/react';
import * as React from 'react';
import { ErrorMessage, InlineMessage } from '../../components';
import type { AppError } from '../../domain';
import { format, setupStrings as strings } from '../../loc';
import type { ISetupProgress, ISetupResult } from '../../provisioning/contracts';
import styles from './Setup.module.scss';
import { adviceFor, setupErrorText, stepText } from './texts';

export const SetupProgress: React.FC<{ progress: ISetupProgress }> = ({ progress: { percent, current } }) => (
  <>
    <ProgressIndicator label={strings.running} percentComplete={percent / 100} ariaValueText={format(strings.percent, percent)}
      description={current ? `${format(strings.percent, percent)}: ${stepText(current)}` : strings.runningText} />
    <p>{strings.runningText}</p>
    {/* A screen reader hears every quarter, not every step. */}
    <span role="status" className={styles.hidden}>{format(strings.percent, Math.floor(percent / 25) * 25)}</span>
  </>
);

/** Setup did not start, or was stopped as a whole. */
export const SetupError: React.FC<{ error: AppError }> = ({ error }) => {
  const text = setupErrorText(error);
  return text ? <InlineMessage kind="error">{text}</InlineMessage> : <ErrorMessage error={error} />;
};

/** The steps that failed: what it means, what to do, and SharePoint's own words. A list that failed three times stands here once. */
export const FailedSteps: React.FC<{ failed: ISetupResult['failed']; text?: string }> = ({ failed, text }) => {
  const steps = failed.filter((step, index) => failed.findIndex(other => other.name === step.name && other.message === step.message) === index);
  return (
    <>
      <InlineMessage kind="error">
        {steps.length === 1 ? strings.failedOneTitle : format(strings.failedTitle, steps.length)}. {strings.failedText} {text}
      </InlineMessage>
      <ul className={styles.list}>
        {steps.map((step, index) => (
          <li key={index}>
            <strong>{stepText(step.name)}</strong>: {adviceFor(step)}
            <div className={styles.subtle}>{format(strings.details, step.message)}</div>
          </li>
        ))}
      </ul>
    </>
  );
};

export const Limits: React.FC = () => (
  <details className={styles.details}>
    <summary>{strings.limitsTitle}</summary>
    <ol className={styles.list}>
      {[
        strings.limit1, strings.limit2, strings.limit3, strings.limit4, strings.limit5, strings.limit6, strings.limit7, strings.limit8
      ].map(text => <li key={text}>{text}</li>)}
    </ol>
  </details>
);

export const GroupsLink: React.FC<{ siteUrl: string }> = ({ siteUrl }) => (
  <Link href={`${siteUrl}/_layouts/15/groups.aspx`} target="_blank" rel="noopener noreferrer" data-interception="off" className={styles.link}>{strings.groupsLink}</Link>
);
