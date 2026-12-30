import { Icon } from '@fluentui/react';
import * as React from 'react';
import { AiError } from '../../ai/errors';
import { Badge, DefaultButton, ErrorMessage, InlineMessage, type Tone, useAction } from '../../components';
import { type AppError } from '../../domain';
import { aiAdminStrings as strings, sharedStrings } from '../../loc';
import styles from './AiAdmin.module.scss';
import { problemDetails, problemText, problemTexts } from './problemText';

/** Runs one action at a time and keeps its error beside the button, where the user looks. */
export function useAiAction(): {
  isBusy: boolean; error: AppError | undefined; clear: () => void;
  run: <T>(action: (claims?: string) => Promise<T>, options?: { success?: string; onSuccess?: (result: T) => void }) => Promise<T | undefined>;
  /** Message with "Try again" or "Sign in and try again". */
  message: React.ReactNode;
} {
  const { isBusy, run: runAction } = useAction();
  const [error, setError] = React.useState<AppError | undefined>();
  const last = React.useRef<((claims?: string) => void) | undefined>(undefined);
  const run = React.useCallback(async <T,>(
    action: (claims?: string) => Promise<T>, options: { success?: string; onSuccess?: (result: T) => void } = {}
  ): Promise<T | undefined> => {
    const start = (claims?: string): Promise<T | undefined> => {
      setError(undefined);
      return runAction(() => action(claims), {
        ...options, onError: caught => {
          if (!(caught instanceof AiError && caught.problem === 'cancelled')) {
            setError(caught);
          }
          return true;
        }
      });
    };
    last.current = claims => { start(claims).catch(() => undefined); };
    return start();
  }, [runAction]);
  return {
    isBusy, error, run, clear: () => setError(undefined),
    message: error && <ProblemMessage error={error} onRetry={claims => last.current?.(claims)} />
  };
}

const RETRY = /^(unreachable|unavailable|time_out|offline|busy|token_failed|release_unreachable|azure_(not_approved|no_access|no_role|unavailable|provider|refused)|settings_not_saved)$/;

export const ProblemMessage: React.FC<{ error: AppError; onRetry?: (claims?: string) => void }> = ({ error, onRetry }) => {
  if (!(error instanceof AiError)) {
    return <ErrorMessage error={error} ruleTexts={problemTexts()} onRetry={onRetry && (() => onRetry())} />;
  }
  const isSignIn = error.problem === 'sign_in' || error.problem === 'token_sign_in';
  const details = problemDetails(error);
  return (
    <InlineMessage kind="error">
      {problemText(error.problem)}
      {details && <span className={styles.details}> {details}</span>}
      {onRetry && (isSignIn || RETRY.test(error.problem)) && (
        <> <button type="button" className={styles.link} onClick={() => onRetry(error.claims)}>{isSignIn ? strings.retrySignIn : sharedStrings.retry}</button></>
      )}
    </InlineMessage>
  );
};

export const CopyButton: React.FC<{ text: string | (() => string); label: string; describes?: string; onFailed?: () => void }> = ({ text, label, describes, onFailed }) => {
  const [state, setState] = React.useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text);
      setState('copied');
    } catch {
      setState('failed');
      onFailed?.();
    }
  };
  return (
    <span className={styles.copyButton}>
      <DefaultButton text={label} iconProps={{ iconName: 'Copy' }} onClick={copy} ariaLabel={describes ? `${label}: ${describes}` : undefined} />
      <span role="status">{state === 'copied' ? strings.copied : state === 'failed' ? strings.copyFailed : ''}</span>
    </span>
  );
};

export const ExternalLink: React.FC<{ href: string; onOpen?: () => void; children?: React.ReactNode }> = ({ href, onOpen, children }) => (
  <a className={styles.external} href={href} target="_blank" rel="noopener noreferrer" data-interception="off" onClick={onOpen}>
    {children} <Icon iconName="OpenInNewWindow" aria-hidden /><span className={styles.visuallyHidden}> {sharedStrings.opensInNewTab}</span>
  </a>
);

export type StepState = 'done' | 'next' | 'later';
const stepTone: Record<StepState, Tone> = { done: 'success', next: 'info', later: 'neutral' };
const stepText: Record<StepState, () => string> = {
  done: () => strings.statusDone, next: () => strings.statusNext, later: () => strings.statusLater
};

/** One task of the setup: who does it, and the controls. */
export const Step: React.FC<{
  title: string; state: StepState; who: string; doneBy?: { by: string; at: string; text: string };
  /** Text for somebody who has no access to this page. */
  instructions?: () => string; children?: React.ReactNode;
}> = ({ title, state, who, doneBy, instructions, children }) => {
  const id = `hd-step-${React.useId().replace(/:/g, '')}`;
  return (
    <section className={styles.step} aria-labelledby={id}>
      <h2 id={id} className={styles.stepTitle}>{title} <Badge tone={stepTone[state]}>{stepText[state]()}</Badge></h2>
      {doneBy && <p className={styles.details}>{doneBy.text}</p>}
      <dl className={styles.facts}>
        <dt>{strings.who}</dt><dd>{who}</dd>
      </dl>
      {children}
      {instructions && <div className={styles.buttons}><CopyButton label={strings.copyInstructions} text={instructions} describes={title} /></div>}
    </section>
  );
};
