import * as React from 'react';
import { type IAsyncState, useAction, useAsync, useMessages } from '../../components';
import type { ISettingsMap, SettingKey } from '../../domain';
import { configurationStrings as strings } from '../../loc';
import { checkSetting, type RuleSettingKey } from '../../rules';
import { useServices } from '../../shell/context';
import { useUnsavedChanges } from '../../shell/router';

export type SettingValues<K extends SettingKey> = Pick<ISettingsMap, K>;

/** Something else on the same page that is saved together with the settings, for example e-mail texts. */
export interface IExtraChanges {
  isDirty: boolean;
  hasErrors?: boolean;
  save: () => Promise<void>;
  reset: () => void;
}

export interface ISettingsForm<K extends SettingKey> {
  state: IAsyncState<SettingValues<K>>;
  values: SettingValues<K> | undefined;
  change: <T extends K>(key: T, value: Partial<ISettingsMap[T]>) => void;
  isDirty: boolean;
  /** Also without a change when the stored text is damaged: saving then repairs it. */
  canSave: boolean;
  isBusy: boolean;
  hasConflict: boolean;
  /** The fields with a problem, after the first attempt to save. */
  hasError: (key: K, field: string) => boolean;
  save: () => Promise<void>;
  reset: () => void;
  /** Forgets the changes and reads what is stored now. */
  reload: () => void;
}

const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * One form on several settings: draft, check, save with protection against overwriting, undo and warning before leaving.
 * `extraErrors` holds field names (`key.field`) that only the screen can judge, for example the host of the logo.
 */
export function useSettingsForm<K extends SettingKey>(
  keys: readonly K[], options: { extraErrors?: (values: SettingValues<K>) => string[]; extra?: IExtraChanges; onSaved?: () => Promise<void> | void } = {}
): ISettingsForm<K> {
  const { configuration } = useServices();
  const messages = useMessages();
  const { run, isBusy } = useAction();
  const { extra } = options;
  const [damaged, setDamaged] = React.useState<SettingKey[]>([]);
  const state = useAsync(async () => {
    // Somebody else may have saved since this browser read the settings.
    configuration.refresh();
    const [values, invalid] = await Promise.all([Promise.all(keys.map(key => configuration.get(key))), configuration.getInvalidKeys()]);
    setDamaged(invalid);
    return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as unknown as SettingValues<K>;
  }, [configuration]);
  const [draft, setDraft] = React.useState<Partial<SettingValues<K>>>({});
  const [isChecked, setIsChecked] = React.useState(false);
  const [hasConflict, setHasConflict] = React.useState(false);

  const stored = state.data;
  const values: SettingValues<K> | undefined = stored && { ...stored, ...draft };
  const changed = stored ? keys.filter(key => draft[key] !== undefined && !isSame(draft[key], stored[key])) : [];
  const isDirty = changed.length > 0 || !!extra?.isDirty;
  const toSave = keys.filter(key => changed.indexOf(key) >= 0 || damaged.indexOf(key) >= 0);
  useUnsavedChanges(isDirty);

  const errors = values && [
    ...keys.flatMap(key => checkSetting(key as RuleSettingKey, values[key] as never).map(field => `${key}.${field}`)), ...(options.extraErrors?.(values) ?? [])
  ];
  const reset = (): void => {
    messages.clear();
    setDraft({});
    setIsChecked(false);
    setHasConflict(false);
    extra?.reset();
  };

  return {
    state,
    values,
    isDirty,
    canSave: isDirty || toSave.length > 0,
    isBusy,
    hasConflict,
    change: (key, value) => {
      if (values) {
        setDraft(current => ({ ...current, [key]: { ...values[key], ...current[key], ...value } }));
      }
    },
    hasError: (key, field) => isChecked && !!errors && errors.indexOf(`${key}.${field}`) >= 0,
    reset,
    reload: () => {
      reset();
      state.reload();
    },
    save: async () => {
      if (!stored || !values) {
        return;
      }
      // A message about the last attempt, such as "Some fields need your attention", must not stay beside the result of this one.
      messages.clear();
      setIsChecked(true);
      if (errors?.some(error => toSave.some(key => error.indexOf(`${key}.`) === 0)) || extra?.hasErrors) {
        messages.show({ kind: 'error', text: strings.checkFields });
        return;
      }
      let current = stored;
      await run(async () => {
        for (const key of toSave) {
          await configuration.set(key, values[key], stored[key]);
          // Each part counts as saved at once, so that a failure of the next one repeats only the rest.
          current = { ...current, [key]: values[key] };
          state.setData(current);
          setDamaged(list => list.filter(item => item !== key));
        }
        if (extra?.isDirty) {
          await extra.save();
        }
        setDraft({});
        setIsChecked(false);
        await options.onSaved?.();
      }, {
        success: strings.saved,
        onError: error => {
          setHasConflict(error.code === 'conflict');
          return error.code === 'conflict';
        }
      });
    }
  };
}
