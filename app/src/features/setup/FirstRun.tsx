import { Icon, ProgressIndicator } from '@fluentui/react';
import * as React from 'react';
import {
  AsyncView, Badge, DefaultButton, InlineMessage, PeoplePicker, PrimaryButton, SelectInput, Switch, TaskDialog, useAsync, useTitleFocus
} from '../../components';
import type { ISiteInfo } from '../../data/contracts';
import type { IPerson } from '../../domain';
import { format, setupStrings as strings } from '../../loc';
import { product } from '../../product';
import type { ISetupFinding, ISetupOptions, ISetupResult } from '../../provisioning/contracts';
import { isUsableTimeZone } from '../../rules/settings';
import type { ISetupHostProps } from './index';
import { FailedSteps, GroupsLink, Limits, SetupError } from './parts';
import { buildPlan, countOpen, type IPlanGroup, isTechnicalName, planText, planTone } from './plan';
import styles from './Setup.module.scss';
import { foreignLists, stepText } from './texts';
import { useSetupRun } from './useSetupRun';

const MAX_PEOPLE = 50;

type Answers = Omit<ISetupOptions, 'requesters' | 'requesterPeople'> & { requesters: ISetupOptions['requesters'] | undefined; requesterPeople: IPerson[] };

/**
 * First run and unfinished setup: a welcome card, then one window with the site, the people and everything that will be created.
 * The person has full control on the site; the shell shows everybody else that the helpdesk is not ready. No router and no
 * shell here, because roles do not exist yet.
 */
const FirstRun: React.FC<ISetupHostProps> = ({ provisioner, services, state, onDone }) => {
  const isNew = state === 'missing';
  const [isOpen, setIsOpen] = React.useState(false);
  const start = useAsync<{ site: ISiteInfo; findings: ISetupFinding[] }>(async () => {
    const [site, findings] = await Promise.all([services.users.getSiteInfo(), provisioner.check()]);
    return { site, findings };
  }, [services, provisioner]);
  const setup = useSetupRun(provisioner);
  // No answer in advance on a new site: "everybody" opens the site, so a person has to decide. A repair changes no members.
  const [answers, setAnswers] = React.useState<Answers>({
    requesters: isNew ? undefined : 'named', requesterPeople: [], supervisors: [], agents: [], addStarterSettings: true
  });
  const [isChecked, setIsChecked] = React.useState(false);
  const isDone = !!setup.result && setup.result.failed.length === 0;
  const findings = start.data?.findings ?? [];
  const foreign = foreignLists(findings);
  const isForeign = foreign.length > 0 || setup.error?.rule === 'earlierVersion';
  const plan = buildPlan(findings, setup);
  const { open, all } = countOpen(plan);

  const run = (): void => {
    setIsChecked(true);
    const { requesters } = answers;
    if (requesters) {
      setup.start({ ...answers, requesters, requesterPeople: requesters === 'named' ? answers.requesterPeople : [] }).catch(() => undefined);
    }
  };
  const leave = (address?: string): void => {
    services.configuration.refresh();
    if (address) {
      window.location.hash = address;
    }
    onDone();
  };
  const checkAgain = (): void => {
    setup.clear();
    start.reload();
  };

  const status = setup.isRunning
    ? <ProgressIndicator percentComplete={setup.progress.percent / 100} ariaValueText={format(strings.percent, setup.progress.percent)}
        label={strings.running} description={setup.progress.current ? `${format(strings.percent, setup.progress.percent)}: ${stepText(setup.progress.current)}` : undefined} />
    : isDone || !start.data || isForeign ? undefined : open > 0 ? format(strings.planCount, open, all) : format(strings.planNothing, all);

  return (
    <>
      <Welcome title={format(isNew ? strings.welcomeTitle : strings.welcomeAgainTitle, product.name)} text={isNew ? strings.welcomeText : strings.welcomeAgainText}>
        {isDone ? <PrimaryButton text={strings.open} onClick={() => leave()} /> : <PrimaryButton text={strings.start} aria-haspopup="dialog" onClick={() => setIsOpen(true)} />}
      </Welcome>
      <TaskDialog title={format(isNew ? strings.firstTitle : strings.welcomeAgainTitle, product.name)} text={isNew ? strings.firstText : strings.againText} icon="Settings"
        isOpen={isOpen} onClose={() => setIsOpen(false)} isBusy={setup.isRunning} status={status} current={isDone ? 'done' : 'start'}
        buttons={isDone ? (
          <>
            <DefaultButton text={strings.nextAiButton} onClick={() => leave('#/supervisor/ai?setup=1')} />
            <PrimaryButton text={strings.open} onClick={() => leave()} />
          </>
        ) : !isForeign && (
          <>
            <DefaultButton text={strings.checkAgain} disabled={setup.isRunning || start.isLoading} onClick={checkAgain} />
            <PrimaryButton text={setup.result || setup.error ? strings.retry : strings.confirm} disabled={setup.isRunning || !start.data} onClick={run} />
          </>
        )}>
        <AsyncView state={start} loadingLabel={strings.healthChecking}>
          {({ site }) => isForeign ? (
            <InlineMessage kind="error">
              <strong>{strings.foreignTitle}</strong>
              <p>{foreign.length > 0 ? format(strings.foreignText, foreign.join(', ')) : strings.earlierVersion}</p>
            </InlineMessage>
          ) : (
            <>
              {setup.error && <SetupError error={setup.error} />}
              {setup.result && !isDone && <FailedSteps failed={setup.result.failed} text={strings.failedFirst} />}
              {isDone && setup.result && <Done result={setup.result} siteUrl={site.siteUrl} hasNamedRequesters={answers.requesters === 'named'} />}
              {!isDone && !setup.isRunning && (
                <>
                  <SiteCard site={site} />
                  <PeopleCard isNew={isNew} answers={answers} isChecked={isChecked} onChange={change => setAnswers(current => ({ ...current, ...change }))}
                    onSearch={text => services.users.searchPeople(text)} />
                </>
              )}
              {setup.isRunning && <InlineMessage kind="info">{strings.runningText}</InlineMessage>}
              <Plan plan={plan} />
              {!isDone && !setup.isRunning && <Limits />}
            </>
          )}
        </AsyncView>
        {/* A screen reader hears every quarter, not every step. */}
        {setup.isRunning && <span role="status" className={styles.hidden}>{format(strings.percent, Math.floor(setup.progress.percent / 25) * 25)}</span>}
      </TaskDialog>
    </>
  );
};
export default FirstRun;

const Welcome: React.FC<{ title: string; text: string; children?: React.ReactNode }> = ({ title, text, children }) => {
  const heading = React.useRef<HTMLHeadingElement>(null);
  useTitleFocus(heading);
  return (
    <div className={styles.welcome}>
      <div className={styles.welcomeCard}>
        <Icon iconName="Settings" aria-hidden className={styles.welcomeIcon} />
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </div>
  );
};

const Card: React.FC<{ title: string; text?: string; children?: React.ReactNode }> = ({ title, text, children }) => (
  <section className={styles.card} aria-label={title}>
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {children}
  </section>
);

const SiteCard: React.FC<{ site: ISiteInfo }> = ({ site }) => (
  <Card title={strings.site}>
    <p><strong>{site.siteTitle}</strong> <span className={styles.subtle}>{site.siteUrl}</span></p>
    <InlineMessage kind="info"><strong>{strings.siteReaders}</strong> {strings.siteAdvice}</InlineMessage>
    {isUsableTimeZone(site.timeZone.id)
      ? <p>{format(strings.timeZone, site.timeZone.label)}. <span className={styles.subtle}>{strings.timeZoneCheck}</span></p>
      : <InlineMessage kind="warning">{format(strings.timeZoneUnknown, site.timeZone.label)}</InlineMessage>}
  </Card>
);

const PeopleCard: React.FC<{
  isNew: boolean; answers: Answers; isChecked: boolean; onChange: (change: Partial<Answers>) => void; onSearch: (text: string) => Promise<IPerson[]>;
}> = ({ isNew, answers, isChecked, onChange, onSearch }) => (
  <Card title={strings.peopleTitle} text={strings.peopleText}>
    <div className={styles.people}>
      <div className={styles.fixed}>
        <span className={styles.fixedLabel}>{strings.admins}</span>
        <span className={styles.fixedValue}>{strings.adminsValue}</span>
        <span className={styles.subtle}>{strings.adminsHint}</span>
      </div>
      <PeoplePicker label={strings.supervisors} hint={strings.supervisorsHint} maxPeople={MAX_PEOPLE} value={answers.supervisors}
        onChange={supervisors => onChange({ supervisors })} onSearch={onSearch} />
      <PeoplePicker label={strings.agents} hint={strings.agentsHint} maxPeople={MAX_PEOPLE} value={answers.agents} onChange={agents => onChange({ agents })} onSearch={onSearch} />
      <div>
        <SelectInput label={strings.requesters} isRequired placeholder={strings.requestersChoose} value={answers.requesters}
          error={isChecked && !answers.requesters ? strings.requestersRequired : undefined}
          options={[
            { key: 'everyone', text: strings.requestersEveryone },
            { key: 'named', text: isNew ? strings.requestersNamed : strings.requestersKeep }
          ]}
          onChange={requesters => onChange({ requesters })} />
        <div className={styles.subtle}>{strings.requestersHint}</div>
      </div>
    </div>
    {answers.requesters === 'everyone' && <InlineMessage kind="warning">{strings.everyoneWarning}</InlineMessage>}
    {answers.requesters === 'named' && isNew && (
      <PeoplePicker label={strings.requesterPeople} maxPeople={MAX_PEOPLE} value={answers.requesterPeople} onChange={requesterPeople => onChange({ requesterPeople })} onSearch={onSearch} />
    )}
    <Switch label={strings.starter} hint={strings.starterHint} checked={answers.addStarterSettings} onChange={addStarterSettings => onChange({ addStarterSettings })} />
  </Card>
);

const Plan: React.FC<{ plan: readonly IPlanGroup[] }> = ({ plan }) => (
  <Card title={strings.planTitle}>
    <table className={styles.plan}>
      <thead><tr><th scope="col">{strings.planItem}</th><th scope="col">{strings.planDetails}</th><th scope="col">{strings.planStatus}</th></tr></thead>
      {plan.map(group => (
        <tbody key={group.title}>
          <tr className={styles.planGroup}><th scope="colgroup" colSpan={3}>{group.title}</th></tr>
          {group.items.map(item => (
            <tr key={item.name}>
              <th scope="row">{item.title}{isTechnicalName(item) && <span className={styles.subtle}>{item.name}</span>}</th>
              <td>{item.details}</td>
              <td><Badge tone={planTone[item.status]}>{planText(item.status)}</Badge></td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
    <p className={styles.planNote}>{strings.whatAccess} {strings.whatKeeps}</p>
  </Card>
);

const Done: React.FC<{ result: ISetupResult; siteUrl: string; hasNamedRequesters: boolean }> = ({ result, siteUrl, hasNamedRequesters }) => (
  <>
    <InlineMessage kind="success">
      {strings.done} {result.created.length > 0 ? format(strings.doneCreated, result.created.length) : strings.doneNothing}
    </InlineMessage>
    <Card title={strings.nextTitle}>
      <ul className={styles.list}>
        {hasNamedRequesters && <li>{strings.nextRequesters} <GroupsLink siteUrl={siteUrl} /></li>}
        <li>{strings.nextConfiguration}</li>
        <li>{strings.nextAi}</li>
      </ul>
    </Card>
  </>
);
