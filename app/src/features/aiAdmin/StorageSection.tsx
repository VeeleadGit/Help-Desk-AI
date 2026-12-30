import * as React from 'react';
import {
  AsyncView, formatDateTime, formatNumber, FormButtons, NumberInput, PrimaryButton, Section, Switch, TextInput, useAction, useAsync
} from '../../components';
import type { IAiTextCleanup, IAssistantSettings } from '../../domain';
import { aiAdminStrings as strings, format, sharedStrings } from '../../loc';
import { useServices } from '../../shell/context';
import { RouteLink, useUnsavedChanges } from '../../shell/router';

interface IStored {
  settings: IAssistantSettings;
  loading: string[];
  cleanup: IAiTextCleanup;
}

/** Storing of questions, the texts shown while waiting, and the way to the figures. */
export const StorageSection: React.FC = () => {
  const { configuration } = useServices();
  const stored = useAsync<IStored>(async () => {
    const [settings, texts, cleanup] = await Promise.all([configuration.get('aibot_settings'), configuration.get('assistant_texts'), configuration.get('ai_text_cleanup')]);
    return { settings, loading: texts.loading, cleanup };
  }, [configuration]);
  return (
    <Section icon="Shield" tone="success" title={strings.storageTitle}>
      <AsyncView state={stored}>{data => <StorageForm key={JSON.stringify(data)} data={data} onSaved={stored.reload} />}</AsyncView>
      <p><RouteLink to="/analytics">{strings.qualityLink}</RouteLink></p>
    </Section>
  );
};

const StorageForm: React.FC<{ data: IStored; onSaved: () => void }> = ({ data, onSaved }) => {
  const { configuration } = useServices();
  const { run, isBusy } = useAction();
  const { settings, cleanup } = data;
  const [isStored, setIsStored] = React.useState(settings.storeQuestions);
  const [days, setDays] = React.useState<number | undefined>(settings.storeQuestionsDays);
  const [texts, setTexts] = React.useState(data.loading.join('\n'));
  const isValid = days !== undefined && days >= 1 && days <= 365;
  const isSettingChanged = isStored !== settings.storeQuestions || days !== settings.storeQuestionsDays;
  const loading = texts.split('\n').map(text => text.trim()).filter(Boolean);
  const isTextChanged = loading.join('\n') !== data.loading.join('\n');
  useUnsavedChanges(isSettingChanged || isTextChanged);
  const save = (): Promise<unknown> => run(async () => {
    if (isSettingChanged) {
      await configuration.set('aibot_settings', { ...settings, storeQuestions: isStored, storeQuestionsDays: days as number });
    }
    if (isTextChanged) {
      await configuration.set('assistant_texts', { loading });
    }
  }, { success: strings.storageSaved, onSuccess: onSaved });
  return (
    <>
      <Switch label={strings.storageStore} hint={strings.storageStoreHint} checked={isStored} onChange={setIsStored} />
      <NumberInput label={strings.storageDays} value={days} onChange={setDays} min={1} max={365} error={isValid ? undefined : strings.storageDaysError} />
      <p>{cleanup.lastRunAt ? format(cleanup.removed === 1 ? strings.storageLastRunOne : strings.storageLastRun, formatDateTime(cleanup.lastRunAt), cleanup.by ?? '', formatNumber(cleanup.removed)) : strings.storageNoRun}</p>
      <TextInput label={strings.storageLoading} hint={strings.storageLoadingHint} value={texts} onChange={setTexts} isMultiline rows={3} maxLength={1000} />
      <FormButtons><PrimaryButton text={sharedStrings.save} disabled={isBusy || !isValid || !(isSettingChanged || isTextChanged)} onClick={save} /></FormButtons>
    </>
  );
};
