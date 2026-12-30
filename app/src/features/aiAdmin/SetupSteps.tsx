import { Checkbox } from '@fluentui/react';
import * as React from 'react';
import { FEW_ARTICLES, type IAiOverview, type IApprovals, NOTICE_VERSION } from '../../ai/admin/AiAdminService';
import { findWrongChoice, type IAzureSubscription, type IInstallChoices, INSTALL_AREAS, type InstallArea, type InstallStage, REGIONS } from '../../ai/admin/AzureInstaller';
import { apiAccessUrl, type IReleaseList } from '../../ai/admin/release';
import {
  Badge, DefaultButton, formatDateTime, FormButtons, InlineMessage, NumberInput, PrimaryButton, Row, Rows, SelectInput, Switch, TextInput
} from '../../components';
import { aiAdminStrings as strings, format } from '../../loc';
import { product } from '../../product';
import { useAi } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { ExternalLink, ProblemMessage, Step, type StepState, useAiAction } from './parts';
import { problemText } from './problemText';
import { TestPanel } from './TestPanel';
import { isRunLost, RunProgress, useRun } from './useRun';

export interface IStepProps {
  overview: IAiOverview;
  /** Reads the stored progress again. */
  onChanged: () => void;
}

const doneBy = (done: { by: string; at: string } | undefined): { by: string; at: string; text: string } | undefined =>
  done && { ...done, text: format(strings.doneBy, done.by, formatDateTime(done.at)) };

export type SetupPart = 'options' | 'approval' | 'azure' | 'start';

/** What is finished follows from what is stored, not from what was clicked. */
export function finishedParts({ consent, setup, info }: IAiOverview): Record<SetupPart, boolean> {
  const isCreated = info.status === 'waiting' || info.status === 'connected';
  return { options: !!consent, approval: !!consent && (!!setup.approved || isCreated), azure: isCreated, start: info.status === 'connected' };
}

/** The task of one part of the setup window. */
export const SetupTasks: React.FC<IStepProps & { part: SetupPart }> = ({ overview, onChanged, part }) => {
  const { options, approval, azure, start } = finishedParts(overview);
  const state = (isDone: boolean, isPossible: boolean): StepState => (isDone ? 'done' : isPossible ? 'next' : 'later');
  switch (part) {
    case 'options': return <NoticeStep overview={overview} onChanged={onChanged} state={state(options, true)} />;
    case 'approval': return <ApprovalStep overview={overview} onChanged={onChanged} state={state(approval, options)} />;
    case 'azure': return <InstallStep overview={overview} onChanged={onChanged} state={state(azure, approval)} />;
    default:
      return (
        <Step title={strings.s4Title} state={state(start, azure)} who={strings.s4Who}>
          <p>{strings.s4Text}</p>
          <TestPanel overview={overview} onChanged={onChanged} />
        </Step>
      );
  }
};

const NoticeStep: React.FC<IStepProps & { state: StepState }> = ({ overview, onChanged, state }) => {
  const { admin } = useAi();
  const { run, isBusy, message } = useAiAction();
  const [isAccepted, setIsAccepted] = React.useState(false);
  const { publishedArticles, consent } = overview;
  return (
    <Step title={strings.s1Title} state={state} who={strings.s1Who} doneBy={doneBy(consent)}>
      <p>{format(strings.s1Articles, publishedArticles)}</p>
      {publishedArticles < FEW_ARTICLES && <InlineMessage kind="warning">{format(strings.s1FewArticles, FEW_ARTICLES)}</InlineMessage>}
      <h3>{strings.s1ResourcesTitle}</h3>
      <p>{strings.s1Resources}</p>
      <h3>{strings.s1CostTitle}</h3>
      <ul>{[strings.s1Cost1, strings.s1Cost2, strings.s1Cost3, strings.s1Cost4].map(text => <li key={text}>{text}</li>)}</ul>
      <InlineMessage kind="info">
        {product.costEstimateUrl
          ? <>{strings.s1Estimate} <ExternalLink href={product.costEstimateUrl}>{strings.s1EstimateLink}</ExternalLink></>
          : strings.s1NoEstimate}
        {' '}<ExternalLink href="https://azure.microsoft.com/pricing/calculator/">{strings.s1Calculator}</ExternalLink>
      </InlineMessage>
      <h3>{strings.s1DataTitle}</h3>
      <ul>{[strings.s1Data1, strings.s1Data2, strings.s1Data3, strings.s1Data4, strings.s1Data5, strings.s1Tenant, strings.s1Limits].map(text => <li key={text}>{text}</li>)}</ul>
      {message}
      {!consent && (
        <>
          <Checkbox label={strings.s1Accept} checked={isAccepted} onChange={(_event, checked) => setIsAccepted(!!checked)} data-version={NOTICE_VERSION} />
          <FormButtons>
            <PrimaryButton text={strings.s1AcceptButton} disabled={!isAccepted || isBusy} onClick={() => run(() => admin.acceptNotice(), { onSuccess: onChanged })} />
          </FormButtons>
        </>
      )}
    </Step>
  );
};

/** Two requests that the package makes. Somebody approves them once in the SharePoint admin center; the app only checks. */
const ApprovalStep: React.FC<IStepProps & { state: StepState }> = ({ overview, onChanged, state }) => {
  const { admin } = useAi();
  const { run, isBusy, message } = useAiAction();
  const [found, setFound] = React.useState<IApprovals | undefined>();
  const { place, setup, consent, hasApiApp } = overview;
  const url = apiAccessUrl(place.sharePointOrigin);
  const isApproved = state === 'done';
  const requests = [
    { key: 'api' as const, title: `${product.apiName} – ${product.apiScope}`, text: strings.s2Api },
    { key: 'azure' as const, title: strings.s2AzureName, text: strings.s2Azure }
  ];
  const instructions = (): string => [
    `${strings.s2Title}\n${strings.who}: ${strings.s2Who}`, strings.s2Text, ...requests.map(({ title, text }) => `- ${title}\n  ${text}`), strings.s2Scope, url
  ].join('\n\n');
  return (
    <Step title={strings.s2Title} state={state} who={strings.s2Who} doneBy={doneBy(setup.approved)} instructions={isApproved ? undefined : instructions}>
      <p>{strings.s2Text}</p>
      <Rows label={strings.s2Requests}>
        {requests.map(({ key, title, text }) => {
          const missing = found?.[key];
          const isKnown = isApproved || !!found;
          return (
            <Row key={key} title={title} text={missing ? <>{problemText(missing.problem)} {missing.backendCode}</> : text}>
              <Badge tone={!isKnown ? 'neutral' : missing ? 'warning' : 'success'}>{!isKnown ? strings.s2Unknown : missing ? strings.s2Missing : strings.s2Approved}</Badge>
            </Row>
          );
        })}
      </Rows>
      <p>{strings.s2Scope}</p>
      <p><ExternalLink href={url}>{strings.s2Link}</ExternalLink></p>
      {!hasApiApp && <InlineMessage kind="warning">{strings.p_app_id_missing}</InlineMessage>}
      {message}
      <FormButtons>
        <PrimaryButton text={isBusy ? strings.s2Checking : strings.s2Check} disabled={isBusy || !consent || !hasApiApp}
          onClick={() => run(claims => admin.checkApprovals({ claims }), { onSuccess: result => { setFound(result); onChanged(); } })} />
      </FormButtons>
    </Step>
  );
};

type Draft = Omit<IInstallChoices, 'area' | 'region' | 'monthlyQuestions' | 'monthlyBudget'> & Partial<Pick<IInstallChoices, 'area' | 'region' | 'monthlyQuestions' | 'monthlyBudget'>>;

const InstallStep: React.FC<IStepProps & { state: StepState }> = ({ overview, onChanged, state }) => {
  const { admin } = useAi();
  const { info, setup, user } = overview;
  const own = setup.run?.kind === 'install' ? setup.run : undefined;
  const { progress, error, retry } = useRun(own, onChanged);
  const install = useAiAction();
  const search = useAiAction();
  const [stage, setStage] = React.useState<InstallStage>('files');
  const [searched, setSearched] = React.useState<'none' | 'running' | undefined>();
  const isLost = isRunLost(error);
  const start = (choices: IInstallChoices): void => {
    setStage('files');
    setSearched(undefined);
    search.clear();
    // Also after a refusal: a run whose answer was lost is stored, and the window then follows it.
    install.run(claims => admin.install(choices, setStage, { claims })).then(onChanged, () => undefined);
  };
  const find = (): void => {
    install.clear();
    search.run(claims => admin.findInstallation({ claims }), {
      onSuccess: result => {
        setSearched(result === 'done' ? undefined : result === 'none' ? 'none' : 'running');
        if (result === 'done') {
          onChanged();
        }
      }
    }).catch(() => undefined);
  };
  const { connection } = info;
  return (
    <Step title={strings.s3Title} state={state} who={strings.s3Who} doneBy={doneBy(state === 'done' && connection ? { by: connection.enteredBy, at: connection.enteredAt } : undefined)}>
      {state === 'done' && <InlineMessage kind="success">{format(strings.s3Done, connection?.code?.endpoint ?? '')}</InlineMessage>}
      {state === 'later' && <p>{strings.s3Later}</p>}
      {state === 'next' && (
        <>
          <p>{strings.s3Text}</p>
          {!admin.canCheckRelease && <InlineMessage kind="warning">{strings.noReleaseKey}</InlineMessage>}
          {own && !install.isBusy && !error && (
            <>
              <RunProgress progress={progress} />
              <p>{format(strings.s3Running, own.resourceGroup, own.by, formatDateTime(own.at))}</p>
            </>
          )}
          {!install.isBusy && error && <ProblemMessage error={error} onRetry={isLost ? undefined : retry} />}
          {(!own || isLost || install.isBusy) && <InstallForm email={user.email} isBusy={install.isBusy} isBlocked={!admin.canCheckRelease || search.isBusy} onStart={start} />}
          {install.isBusy && <RunProgress stage={stage} />}
          {!own && install.message}
          {(!own || isLost) && !install.isBusy && (
            <>
              <p className={styles.details}>{strings.s3Existing}</p>
              <div className={styles.buttons}><DefaultButton text={search.isBusy ? strings.s3Finding : strings.s3Find} disabled={search.isBusy} onClick={find} /></div>
              {search.message}
              {searched && <InlineMessage kind="info">{searched === 'none' ? strings.s3NotFound : strings.progressRunning}</InlineMessage>}
            </>
          )}
        </>
      )}
    </Step>
  );
};

const InstallForm: React.FC<{ email: string; isBusy: boolean; isBlocked: boolean; onStart: (choices: IInstallChoices) => void }> = ({ email, isBusy, isBlocked, onStart }) => {
  const { admin } = useAi();
  const { run, isBusy: isReading, message } = useAiAction();
  const [subscriptions, setSubscriptions] = React.useState<IAzureSubscription[] | undefined>();
  const [isTried, setIsTried] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft>({ subscriptionId: '', resourceGroup: 'rg-helpdesk-ai', monthlyQuestions: 1000, alertEmail: email, monthlyBudget: 0, isLocked: true });
  const change = (values: Partial<Draft>): void => setDraft(before => ({ ...before, ...values }));
  React.useEffect(() => {
    run(claims => admin.listSubscriptions({ claims }), {
      onSuccess: found => {
        setSubscriptions(found);
        if (found.length === 1) {
          setDraft(before => ({ ...before, subscriptionId: found[0].id }));
        }
      }
    }).catch(() => undefined);
  }, [admin, run]);
  const wrong = isTried ? findWrongChoice(draft) : undefined;
  const fault = (name: keyof IInstallChoices): string | undefined => (wrong === name ? strings[`wrong_${name}` as 'wrong_region'] : undefined);
  const submit = (): void => {
    setIsTried(true);
    if (!findWrongChoice(draft)) {
      onStart(draft as IInstallChoices);
    }
  };
  return (
    <>
      {message}
      <div className={styles.limits}>
        <SelectInput label={strings.fSubscription} isRequired disabled={isBusy || !subscriptions} placeholder={isReading ? strings.fReading : strings.fChoose} value={draft.subscriptionId || undefined}
          error={fault('subscriptionId')} options={(subscriptions ?? []).map(({ id, name }) => ({ key: id, text: name }))} onChange={subscriptionId => change({ subscriptionId })} />
        <TextInput label={strings.fGroup} hint={strings.fGroupHint} isRequired disabled={isBusy} maxLength={90} value={draft.resourceGroup} error={fault('resourceGroup')} onChange={resourceGroup => change({ resourceGroup })} />
        <SelectInput<InstallArea> label={strings.areaLabel} hint={strings.fAreaHint} isRequired disabled={isBusy} placeholder={strings.fChoose} value={draft.area} error={fault('area')}
          options={INSTALL_AREAS.map(key => ({ key, text: strings[`area_${key}` as const] }))} onChange={area => change({ area, region: REGIONS[area].some(({ name }) => name === draft.region) ? draft.region : undefined })} />
        <SelectInput label={strings.fRegion} hint={strings.fRegionHint} isRequired disabled={isBusy || !draft.area} placeholder={draft.area ? strings.fChoose : strings.fAreaFirst} value={draft.region} error={fault('region')}
          options={(draft.area ? REGIONS[draft.area] : []).map(({ name, label }) => ({ key: name, text: label }))} onChange={region => change({ region })} />
        <NumberInput label={strings.fQuestions} hint={strings.fQuestionsHint} isRequired disabled={isBusy} min={0} max={1000000} value={draft.monthlyQuestions} error={fault('monthlyQuestions')} onChange={monthlyQuestions => change({ monthlyQuestions })} />
        <NumberInput label={strings.fBudget} hint={strings.fBudgetHint} disabled={isBusy} min={0} max={9999999} value={draft.monthlyBudget} error={fault('monthlyBudget')} onChange={monthlyBudget => change({ monthlyBudget })} />
        <TextInput label={strings.fEmail} hint={strings.fEmailHint} disabled={isBusy} value={draft.alertEmail} error={fault('alertEmail')} onChange={alertEmail => change({ alertEmail: alertEmail.trim() })} />
        <Switch label={strings.fLock} hint={strings.fLockHint} disabled={isBusy} checked={draft.isLocked} onChange={isLocked => change({ isLocked })} />
      </div>
      <InlineMessage kind="info">{strings.s3Cost}</InlineMessage>
      <FormButtons><PrimaryButton text={strings.s3Create} disabled={isBusy || isBlocked || !subscriptions} onClick={submit} /></FormButtons>
    </>
  );
};

export const Advisories: React.FC<{ release: Pick<IReleaseList, 'advisories'> }> = ({ release }) => (
  <>
    {release.advisories.map(item => (
      <InlineMessage key={item.id} kind="warning">
        <strong>{format(strings.updateNotice, item.severity, item.title)}</strong> {item.text} {format(strings.updateAffected, item.affectedVersions)}
      </InlineMessage>
    ))}
  </>
);
