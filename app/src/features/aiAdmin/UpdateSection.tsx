import * as React from 'react';
import type { IReleaseList } from '../../ai/admin/release';
import { compareVersions } from '../../ai/versions';
import { DefaultButton, formatDate, formatDateTime, InlineMessage, Section, Switch } from '../../components';
import { aiAdminStrings as strings, format } from '../../loc';
import { useAi, useApp } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { useAiAction } from './parts';
import { Advisories, type IStepProps } from './SetupSteps';
import { ChangeButton } from './useRun';

/** New versions of this app, also without AI, and of the backend. The store tells nobody about a new version. */
export const UpdateSection: React.FC<IStepProps> = ({ overview, onChanged }) => {
  const { admin } = useAi();
  const { host } = useApp();
  const { run, isBusy, message } = useAiAction();
  const [list, setList] = React.useState<IReleaseList | undefined>();
  const { info, setup, appUpdate } = overview;
  const code = info.status === 'connected' || info.problem === 'backend_too_old' ? info.connection?.code : undefined;
  return (
    <Section icon="Refresh" tone="info" title={strings.updateTitle}>
      <p>{strings.updateText}</p>
      {!admin.canCheckRelease && <InlineMessage kind="warning">{strings.noReleaseKey}</InlineMessage>}
      {message}
      {list && <Advisories release={list} />}
      <p>
        {format(strings.updateInstalled, host.appVersion)}{' '}
        {!appUpdate && setup.releaseAppVersion && strings.updateAppNone}{' '}
        {setup.releaseCheckedAt ? format(strings.updateLast, formatDateTime(setup.releaseCheckedAt)) : strings.updateNever}
      </p>
      {appUpdate && <InlineMessage kind="warning">{format(strings.updateAppAvailable, appUpdate.available, appUpdate.installed)} {strings.updateAppHow}</InlineMessage>}
      <div className={styles.buttons}>
        <DefaultButton text={strings.updateCheck} disabled={isBusy || !admin.canCheckRelease}
          onClick={() => run(() => admin.checkForUpdates(), { onSuccess: value => { setList(value); onChanged(); } })} />
      </div>
      {code && (list ? <BackendUpdate list={list} installed={code.backend} overview={overview} onChanged={onChanged} />
        // A run that was started before this page was opened.
        : setup.run?.kind === 'update' && <ChangeButton kind="update" text={strings.updateStart} success={strings.updateDone} overview={overview} onChanged={onChanged} />)}
      {admin.canCheckRelease && (
        <Switch label={strings.updateAuto} hint={strings.updateAutoHint} checked={!!setup.releaseAutoCheck} disabled={isBusy}
          onChange={isOn => { run(() => admin.setAutoCheck(isOn), { onSuccess: onChanged }).catch(() => undefined); }} />
      )}
    </Section>
  );
};

const BackendUpdate: React.FC<IStepProps & { list: IReleaseList; installed: string }> = ({ list, installed, overview, onChanged }) => {
  const { current, previous, issuedAt } = list;
  const isNewer = compareVersions(current.backendVersion, installed) > 0;
  const hasPrevious = previous && compareVersions(previous.backendVersion, installed) < 0;
  return (
    <>
      <InlineMessage kind={isNewer ? 'warning' : 'success'}>
        {isNewer ? format(strings.updateAvailable, current.backendVersion, installed, formatDate(issuedAt)) : format(strings.updateNone, installed, formatDate(issuedAt))}
      </InlineMessage>
      {(isNewer || hasPrevious) && <p>{strings.updateHow}</p>}
      <div className={styles.buttons}>
        {isNewer && <ChangeButton kind="update" isPrimary text={format(strings.updateInstall, current.backendVersion)} success={strings.updateDone} overview={overview} onChanged={onChanged} />}
        {hasPrevious && <ChangeButton kind="previous" text={format(strings.updatePrevious, previous.backendVersion)} success={strings.updateDone} overview={overview} onChanged={onChanged} />}
      </div>
    </>
  );
};
