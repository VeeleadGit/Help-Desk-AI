import * as React from 'react';
import { resourceGroupUrl } from '../../ai/admin/release';
import type { BackendSettings, BackendState } from '../../ai/contract';
import {
  Banner, CardGrid, DefaultButton, FactGrid, formatDate, formatDateTime, formatNumber, FormButtons, InlineMessage, NumberInput, PrimaryButton, RobotMark, robotGreetings, Section, StatCard,
  TileInput, useMessages
} from '../../components';
import { aiAdminStrings as strings, assistantStrings, format } from '../../loc';
import { useAi, useApp } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { ExternalLink, useAiAction } from './parts';
import type { IStepProps } from './SetupSteps';

const WARN_DAYS = 90;
const STATES: readonly BackendState[] = ['off', 'admins', 'everyone'];
const STATE_ICONS: Record<BackendState, string> = { off: 'Blocked', admins: 'Shield', everyone: 'People' };

/** Daily work of the AI administrator. Each part calls Azure only after a click. */
export const StatusSection: React.FC<Pick<IStepProps, 'overview'>> = ({ overview }) => {
  const { branding, user } = useApp();
  const { info, lastTest, pause, place } = overview;
  const state = pause.paused ? format(strings.statePaused, strings[`state_${info.state}` as const]) : strings[`state_${info.state}` as const];
  const connection = info.connection;
  if (!connection) {
    return null;
  }
  const { code } = connection;
  const retirement = lastTest?.modelRetirementDate;
  const isRetiring = !!retirement && Date.parse(retirement) - Date.now() < WARN_DAYS * 86400000;
  const todo = [
    ...(info.state === 'off' ? [format(strings.nextTry, branding.assistantName || assistantStrings.defaultName)] : []),
    ...(info.state !== 'everyone' ? [strings.nextOn] : [])
  ];
  return (
    <div className={styles.top}>
      <Banner isTall picture={<RobotMark size={132} greetings={robotGreetings(user.person.name)} />} title={branding.assistantName || assistantStrings.defaultName} text={`${strings.stateTitle}: ${state}`}
        chips={[`${strings.versionLabel} ${code.backend}`, strings[`area_${connection.processingArea}` as const]]} />
      <Section icon="Globe" tone="info" title={strings.statusTitle}>
      <FactGrid items={[
        { icon: 'People', label: strings.stateTitle, value: state },
        { icon: 'Tag', label: strings.versionLabel, value: code.backend },
        ...(/\d/.test(lastTest?.chatModelVersion ?? '') ? [{ icon: 'Robot', label: strings.modelLabel, value: lastTest?.chatModelVersion }] : []),
        { icon: 'Shield', label: strings.areaLabel, value: strings[`area_${connection.processingArea}` as const] },
        { icon: 'Link', label: strings.addressLabel, value: code.endpoint, isWide: true },
        {
          icon: 'Library', label: strings.resourceGroupLabel, isWide: true,
          value: <>{code.resourceGroup} <ExternalLink href={resourceGroupUrl(place.tenantId, code.subscriptionId, code.resourceGroup)}>{strings.openResourceGroup}</ExternalLink></>
        },
        ...(connection.savedBy && connection.savedAt ? [{ icon: 'Accept', label: strings.savedLabel, value: format(strings.doneBy, connection.savedBy, formatDateTime(connection.savedAt)), isWide: true }] : [])
      ]} />
      {isRetiring && <InlineMessage kind="warning">{format(strings.retirementSoon, formatDate(retirement))}</InlineMessage>}
      {todo.length > 0 && (
        <div className={styles.next}><InlineMessage kind="info"><strong>{strings.nextTitle}</strong><ol>{todo.map(text => <li key={text}>{text}</li>)}</ol></InlineMessage></div>
      )}
    </Section>
    </div>
  );
};

export const StateSection: React.FC<IStepProps> = ({ overview, onChanged }) => {
  const { admin, assistant } = useAi();
  const { run, isBusy, message } = useAiAction();
  const messages = useMessages();
  const { info, pause } = overview;
  const [choice, setChoice] = React.useState<BackendState>(info.state);
  React.useEffect(() => setChoice(info.state), [info.state]);
  const finish = (): void => {
    onChanged();
    assistant.refreshAccess().catch(() => undefined);
  };
  const apply = (): Promise<unknown> => run(claims => admin.updateSettings({ state: choice }, { claims }), {
    onSuccess: settings => {
      messages.show({ kind: 'success', text: format(strings.stateApplied, strings[`state_${settings.state}` as const]) });
      finish();
    }
  });
  return (
    <Section icon="People" title={strings.stateTitle}>
      <p>{strings.stateText}</p>
      <TileInput<BackendState> label={strings.stateTitle} isBare value={choice} onChange={setChoice}
        options={STATES.map(key => ({ key, icon: STATE_ICONS[key], text: strings[`state_${key}` as const], hint: strings[`state_${key}Text` as const] }))} />
      {message}
      <FormButtons><PrimaryButton text={strings.stateApply} disabled={isBusy || choice === info.state} onClick={apply} /></FormButtons>
      {pause.paused && <InlineMessage kind="warning">{format(strings.pausedText, pause.by ?? '', formatDateTime(pause.at), pause.reason ?? '')}</InlineMessage>}
      <p>{strings.pauseText}</p>
      <DefaultButton text={pause.paused ? strings.resume : strings.pause} disabled={isBusy}
        onClick={() => run(() => assistant.setPaused(!pause.paused), { success: pause.paused ? strings.resumeDone : strings.pauseDone, onSuccess: finish })} />
    </Section>
  );
};

export const UsageSection: React.FC = () => {
  const { admin } = useAi();
  const { run, isBusy, message } = useAiAction();
  const [settings, setSettings] = React.useState<BackendSettings | undefined>();
  const read = (): Promise<unknown> => run(claims => admin.getSettings({ claims }), { onSuccess: setSettings });
  return (
    <Section icon="BarChart4" tone="info" title={strings.usageTitle}>
      {message}
      {settings && <Usage key={JSON.stringify(settings)} settings={settings} isBusy={isBusy}
        onSave={(monthly, daily) => run(claims => admin.updateSettings({ monthly_question_limit: monthly, daily_questions_per_user: daily }, { claims }),
          { success: strings.usageSaved, onSuccess: setSettings })} />}
      <FormButtons><DefaultButton text={settings ? strings.usageRefresh : strings.usageRead} disabled={isBusy} onClick={read} /></FormButtons>
    </Section>
  );
};

const Usage: React.FC<{ settings: BackendSettings; isBusy: boolean; onSave: (monthly: number, daily: number) => void }> = ({ settings, isBusy, onSave }) => {
  const { monthly_questions_used: used, monthly_question_limit: limit, monthly_question_ceiling: ceiling, daily_questions_per_user: perDay } = settings;
  const [monthly, setMonthly] = React.useState<number | undefined>(limit);
  const [daily, setDaily] = React.useState<number | undefined>(perDay);
  const isMonthlyValid = monthly !== undefined && monthly >= 0 && monthly <= ceiling;
  const isDailyValid = daily !== undefined && daily >= 1 && daily <= 200;
  const isHigh = used >= limit * 0.8;
  return (
    <>
      <CardGrid>
        <StatCard label={strings.usageUsed} value={used} tone={isHigh ? 'warning' : undefined} hint={format(strings.usageOf, formatNumber(limit), formatDate(settings.period_ends_at))} />
      </CardGrid>
      {isHigh && <InlineMessage kind="warning">{strings.usageHigh}</InlineMessage>}
      <div className={styles.limits}>
        <NumberInput label={strings.usageMonthly} hint={format(strings.usageMonthlyHint, formatNumber(ceiling))} value={monthly} onChange={setMonthly} min={0} max={ceiling}
          error={isMonthlyValid ? undefined : format(strings.usageInvalid, 0, formatNumber(ceiling))} />
        <NumberInput label={strings.usageDaily} hint={strings.usageDailyHint} value={daily} onChange={setDaily} min={1} max={200}
          error={isDailyValid ? undefined : format(strings.usageInvalid, 1, 200)} />
      </div>
      <FormButtons>
        <PrimaryButton text={strings.stateApply} disabled={isBusy || !isMonthlyValid || !isDailyValid || (monthly === limit && daily === perDay)}
          onClick={() => onSave(monthly as number, daily as number)} />
      </FormButtons>
    </>
  );
};
