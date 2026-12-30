import { Spinner } from '@fluentui/react';
import * as React from 'react';
import type { IAiOverview, InstallProgress, IStoredRun, RunKind } from '../../ai/admin/AiAdminService';
import type { InstallStage } from '../../ai/admin/AzureInstaller';
import { AiError } from '../../ai/errors';
import { DefaultButton, PrimaryButton, useMessages } from '../../components';
import { type AppError, toAppError } from '../../domain';
import { aiAdminStrings as strings } from '../../loc';
import { useAi } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { ProblemMessage, useAiAction } from './parts';

export interface IFollowedRun {
  progress: InstallProgress | undefined;
  error: AppError | undefined;
  retry: (claims?: string) => void;
}

/** Looks for the result of a run that this app has started. Closing the window stops only the looking; Azure goes on. */
export function useRun(run: IStoredRun | undefined, onFinished: (isDone: boolean) => void): IFollowedRun {
  const { admin } = useAi();
  const [progress, setProgress] = React.useState<InstallProgress | undefined>();
  const [error, setError] = React.useState<AppError | undefined>();
  const [attempt, setAttempt] = React.useState(0);
  const finished = React.useRef(onFinished);
  finished.current = onFinished;
  const id = run && `${run.subscriptionId}/${run.resourceGroup}/${run.deployment}`;
  React.useEffect(() => {
    setError(undefined);
    setProgress(undefined);
    if (!id) {
      return undefined;
    }
    const abort = new AbortController();
    admin.followRun(value => !abort.signal.aborted && setProgress(value), abort.signal).then(
      isDone => !abort.signal.aborted && finished.current(isDone),
      caught => !abort.signal.aborted && setError(toAppError(caught))
    );
    return () => abort.abort();
  }, [admin, id, attempt]);
  return { progress, error, retry: () => setAttempt(value => value + 1) };
}

/** Azure has ended the run without a usable result. Everything else can pass by itself, so the app only looks again. */
export function isRunLost(error: AppError | undefined): boolean {
  return error instanceof AiError && /^(azure_failed|azure_result|code_)/.test(error.problem);
}

/** What happens now, for the eye and for a screen reader. */
export const RunProgress: React.FC<{ stage?: InstallStage; progress?: InstallProgress }> = ({ stage, progress }) => (
  <Spinner className={styles.progress} labelPosition="right" ariaLive="polite"
    label={stage ? strings[`stage_${stage}` as const] : progress === 'starting' ? strings.progressStarting : strings.progressRunning} />
);

/** A button that runs a template again on the installation that exists: another version, or the person as a new AI administrator. */
export const ChangeButton: React.FC<{
  kind: Exclude<RunKind, 'install'>; text: string; success: string; isPrimary?: boolean; overview: IAiOverview; onChanged: () => void;
}> = ({ kind, text, success, isPrimary, overview, onChanged }) => {
  const { admin } = useAi();
  const messages = useMessages();
  const { run, isBusy, message } = useAiAction();
  const [stage, setStage] = React.useState<InstallStage>('files');
  const own = overview.setup.run?.kind === kind ? overview.setup.run : undefined;
  const { progress, error, retry } = useRun(own, isDone => {
    if (isDone) {
      messages.show({ kind: 'success', text: success });
    }
    onChanged();
  });
  const start = (): void => {
    setStage('files');
    run(claims => admin.changeInstallation(kind, setStage, { claims })).then(onChanged, () => undefined);
  };
  const Button = isPrimary ? PrimaryButton : DefaultButton;
  if (own && !isBusy && !error) {
    return <RunProgress progress={progress} />;
  }
  return (
    <>
      {isBusy ? <RunProgress stage={stage} /> : <Button text={text} onClick={start} />}
      {message ?? (!isBusy && error && <ProblemMessage error={error} onRetry={isRunLost(error) ? undefined : retry} />)}
    </>
  );
};
