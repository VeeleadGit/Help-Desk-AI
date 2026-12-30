import { Icon } from '@fluentui/react';
import * as React from 'react';
import {
  Badge, Banner, Caption, DefaultButton, ErrorMessage, FactGrid, formatDateTime, InlineMessage, Loading, Page, PrimaryButton, Section, Surface, Tile, useAsync, useConfirm
} from '../../components';
import type { SettingKey } from '../../domain';
import { configurationStrings, format, setupStrings as strings } from '../../loc';
import type { ISetupFinding, ISetupOptions } from '../../provisioning/contracts';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { FailedSteps, Limits, SetupError, SetupProgress } from './parts';
import styles from './Setup.module.scss';
import { describeFinding, foreignLists, isSecurityFinding, sortFindings } from './texts';
import { type ISetupRun, useSetupRun } from './useSetupRun';

/** Repair and update change no members and add no categories. */
const REPAIR: ISetupOptions = { requesters: 'named', supervisors: [], agents: [], addStarterSettings: false };

/** For site owners: is everything in place, what is different, and repair with one click. */
const HealthScreen: React.FC = () => {
  const { provisioner } = useApp();
  const repair = useSetupRun(provisioner);
  return (
    <Page icon="Health" title={strings.title} subtitle={strings.subtitle}>
      <Health repair={repair} />
      <Facts version={repair.result} />
      <Surface><Limits /></Surface>
    </Page>
  );
};
export default HealthScreen;

const Health: React.FC<{ repair: ISetupRun }> = ({ repair }) => {
  const { provisioner, services } = useApp();
  const confirm = useConfirm();
  const health = useAsync(async () => {
    const [findings, state] = await Promise.all([provisioner.check(), provisioner.getState()]);
    return { findings: sortFindings(findings), needsUpdate: state === 'update_available' };
  }, [provisioner]);
  const findings = health.data?.findings ?? [];
  const needsUpdate = !!health.data?.needsUpdate;
  const foreign = foreignLists(findings);

  const start = async (): Promise<void> => {
    const isSure = await confirm({
      title: needsUpdate ? strings.updateConfirm : format(strings.repairTitle, findings.length), text: strings.repairText,
      confirmText: needsUpdate ? strings.update : strings.repair
    });
    if (isSure) {
      await repair.start(REPAIR);
      services.configuration.refresh();
      health.reload();
    }
  };
  const checkAgain = (): void => {
    repair.clear();
    health.reload();
  };

  return (
    <Section icon="Shield" tone="success" title={strings.health} commands={(
      <>
        {findings.length > 0 && foreign.length === 0 && (
          <PrimaryButton text={needsUpdate ? strings.update : strings.repair} disabled={repair.isRunning || health.isLoading} onClick={start} />
        )}
        <DefaultButton text={strings.healthCheck} iconProps={{ iconName: 'Refresh' }} disabled={repair.isRunning || health.isLoading} onClick={checkAgain} />
      </>
    )}>
      {repair.isRunning && <SetupProgress progress={repair.progress} />}
      {repair.error && <SetupError error={repair.error} />}
      {repair.result && (repair.result.failed.length > 0
        ? <FailedSteps failed={repair.result.failed} />
        : <InlineMessage kind="success">{strings.repairDone}</InlineMessage>)}
      {health.error && <ErrorMessage error={health.error} onRetry={health.reload} />}
      {!repair.isRunning && health.isLoading && <Loading label={strings.healthChecking} />}
      {!repair.isRunning && !health.isLoading && !health.error && health.data && (
        <Findings findings={findings} foreign={foreign} needsUpdate={needsUpdate} isAfterRepair={!!repair.result} />
      )}
    </Section>
  );
};

const Findings: React.FC<{ findings: ISetupFinding[]; foreign: string[]; needsUpdate: boolean; isAfterRepair: boolean }> = ({ findings, foreign, needsUpdate, isAfterRepair }) => {
  if (findings.length === 0) {
    return (
      <div className={styles.health}>
        <Banner isTall tone="success" isResult picture={<Icon iconName="Shield" />} title={strings.healthGood} text={strings.healthOk} />
        <Parts findings={findings} />
      </div>
    );
  }
  const hasSecurity = findings.some(isSecurityFinding);
  return (
    <>
      <div className={styles.health}>
      <Banner isTall tone={hasSecurity ? 'danger' : 'warning'} isResult picture={<Icon iconName="Warning" />}
        title={findings.length === 1 ? strings.healthProblemsOne : format(strings.healthProblems, findings.length)}
        text={[
          needsUpdate ? `${strings.updateTitle}. ${strings.updateText}` : '', hasSecurity ? strings.healthSecurity : '',
          foreign.length > 0 ? format(strings.foreignText, foreign.join(', ')) : isAfterRepair ? strings.repairLeft : ''
        ].filter(Boolean).join(' ')} />
      <Parts findings={findings} />
      </div>
      <ul className={styles.findings} aria-label={strings.health}>
        {findings.map((finding, index) => (
          <li key={index}><Tile icon={isSecurityFinding(finding) ? 'Lock' : 'Repair'} tone={isSecurityFinding(finding) ? 'danger' : 'warning'} /><span>{isSecurityFinding(finding) && <><Badge tone="danger">{strings.security}</Badge> </>}{describeFinding(finding)}</span></li>
        ))}
      </ul>
    </>
  );
};

type Part = 'lists' | 'columns' | 'groups' | 'permissions' | 'settings';
const PARTS: readonly { key: Part; icon: string }[] = [
  { key: 'lists', icon: 'Library' }, { key: 'columns', icon: 'BulletedList' }, { key: 'groups', icon: 'People' }, { key: 'permissions', icon: 'Lock' }, { key: 'settings', icon: 'Settings' }
];
const partOf = (finding: ISetupFinding): Part => (isSecurityFinding(finding) || finding.area === 'permission' ? 'permissions'
  : finding.area === 'list' ? 'lists' : finding.area === 'group' ? 'groups' : finding.area === 'settings' ? 'settings' : 'columns');

/** What the check looks at, each with its own result. */
const Parts: React.FC<{ findings: readonly ISetupFinding[] }> = ({ findings }) => (
  <ul className={styles.parts} aria-label={strings.healthParts}>
    {PARTS.map(({ key, icon }) => {
      const count = findings.filter(finding => partOf(finding) === key).length;
      return (
        <li key={key}>
          <Tile icon={icon} tone={count === 0 ? 'success' : key === 'permissions' ? 'danger' : 'warning'} />
          <div><strong>{strings[`check_${key}`]}</strong><Caption>{strings[`checkText_${key}`]}</Caption></div>
          <Badge tone={count === 0 ? 'success' : key === 'permissions' ? 'danger' : 'warning'}>{count === 0 ? strings.checkOk : count === 1 ? strings.checkOne : format(strings.checkMany, count)}</Badge>
        </li>
      );
    })}
  </ul>
);

const Facts: React.FC<{ version: unknown }> = ({ version }) => {
  const { services, site } = useApp();
  const facts = useAsync(async () => {
    const [schema, invalid] = await Promise.all([
      services.configuration.get('schemaVersion'), services.configuration.getInvalidKeys()
    ]);
    return { schema, invalid };
  }, [services, version]);
  const nameOf = (key: SettingKey): string => configurationStrings[`setting_${key}` as const];
  return (
    <Section icon="Info" tone="info" title={strings.facts}>
      {facts.error && <ErrorMessage error={facts.error} onRetry={facts.reload} />}
      {!facts.data && !facts.error && <Loading />}
      {facts.data && (
        <FactGrid items={[
          { icon: 'Globe', tone: 'info', label: strings.factSite, value: `${site.siteTitle} (${site.siteUrl})`, isWide: true },
          { icon: 'Clock', label: strings.factTimeZone, value: site.timeZone.id ? site.timeZone.label : format(strings.timeZoneUnknown, site.timeZone.label) },
          { icon: 'Library', label: strings.factVersion, value: facts.data.schema.version },
          ...(facts.data.schema.lastRunAt ? [{ icon: 'History', label: strings.factLastRun, value: format(strings.factLastRunBy, formatDateTime(facts.data.schema.lastRunAt), facts.data.schema.by ?? '') }] : []),
          {
            icon: 'Settings', tone: facts.data.invalid.length === 0 ? 'success' as const : 'warning' as const, label: strings.factSettings,
            value: facts.data.invalid.length === 0 ? strings.factSettingsOk : (
              <>{format(strings.factSettingsBad, facts.data.invalid.map(nameOf).join(', '))}. <RouteLink to="/configuration" className={styles.link}>{strings.factSettingsLink}</RouteLink></>
            )
          }
        ]} />
      )}
    </Section>
  );
};
