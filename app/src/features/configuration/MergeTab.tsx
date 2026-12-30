import * as React from 'react';
import { NumberInput, Switch } from '../../components';
import { configurationStrings as strings, format } from '../../loc';
import type { ITabProps } from './ConfigurationScreen';
import styles from './Configuration.module.scss';
import { toField } from './model';
import { SettingsForm } from './SettingsForm';
import { useSettingsForm } from './useSettingsForm';

/** A group of one ticket is none, and the rules read a smaller number as "no limit". */
const SMALLEST_GROUP = 2;
const DEFAULT_GROUP = 10;

export const MergeTab: React.FC<ITabProps> = ({ onSaved }) => {
  const form = useSettingsForm(['merge_settings'], {
    onSaved,
    extraErrors: ({ merge_settings: { maxPerGroup } }) => (maxPerGroup === 1 ? ['merge_settings.maxPerGroup'] : [])
  });
  return (
    <SettingsForm form={form}>
      {({ merge_settings: { enabled, maxPerGroup } }) => {
        const isLimited = maxPerGroup !== 0;
        return (
          <div className={styles.fields}>
            <Switch label={strings.mergeEnabled} hint={strings.mergeEnabledHint} checked={enabled}
              onChange={value => form.change('merge_settings', { enabled: value })} />
            <Switch label={strings.mergeLimited} checked={isLimited} disabled={!enabled}
              onChange={value => form.change('merge_settings', { maxPerGroup: value ? DEFAULT_GROUP : 0 })} />
            {isLimited && (
              <NumberInput label={strings.mergeMax} hint={strings.mergeMaxHint} value={toField(maxPerGroup)} min={SMALLEST_GROUP} disabled={!enabled}
                error={form.hasError('merge_settings', 'maxPerGroup') ? format(strings.numberFrom, SMALLEST_GROUP) : undefined}
                onChange={value => form.change('merge_settings', { maxPerGroup: toNumber(value) })} />
            )}
          </div>
        );
      }}
    </SettingsForm>
  );
};

/** An empty field is not a number; 0 would mean "no limit". */
function toNumber(value: number | undefined): number {
  return value === undefined || value < SMALLEST_GROUP ? NaN : value;
}
