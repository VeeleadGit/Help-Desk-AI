import { ChoiceGroup } from '@fluentui/react';
import * as React from 'react';
import { NumberInput, PeoplePicker, Switch, useAsync } from '../../components';
import type { AssignmentFallback } from '../../domain';
import { configurationStrings as strings, format } from '../../loc';
import { useServices } from '../../shell/context';
import type { ITabProps } from './ConfigurationScreen';
import styles from './Configuration.module.scss';
import { toField } from './model';
import { SettingsForm } from './SettingsForm';
import { useSettingsForm } from './useSettingsForm';

const MAX_SUPERVISORS = 20;

export const AssignmentTab: React.FC<ITabProps> = ({ onSaved }) => {
  const { users } = useServices();
  const form = useSettingsForm(['auto_assignment'], { onSaved });
  // Only a help while choosing: people who belong to the group through another group are found by name.
  const supervisors = useAsync(() => users.listRoleMembers('supervisor').catch(() => []), [users]);
  return (
    <SettingsForm form={form}>
      {({ auto_assignment: settings }) => (
        <>
          <p className={styles.hint}>{strings.assignmentHow}</p>
          <div className={styles.fields}>
            <Switch label={strings.assignmentEnabled} hint={strings.assignmentEnabledHint} checked={settings.enabled}
              onChange={enabled => form.change('auto_assignment', { enabled })} />
            {settings.enabled && (
              <ChoiceGroup label={strings.assignmentFallback} selectedKey={settings.fallback}
                options={[
                  { key: 'Unassigned', text: strings.fallbackUnassigned },
                  { key: 'Round-Robin', text: strings.fallbackRoundRobin },
                  { key: 'Supervisor', text: strings.fallbackSupervisor }
                ]}
                onChange={(_event, option) => option && form.change('auto_assignment', { fallback: option.key as AssignmentFallback })} />
            )}
            {/* Also when the rule is off, if this field stops the saving. */}
            {settings.fallback === 'Supervisor' && (settings.enabled || form.hasError('auto_assignment', 'fallbackSupervisors')) && (
              <PeoplePicker label={strings.fallbackPeople} hint={strings.fallbackPeopleHint} isRequired maxPeople={MAX_SUPERVISORS}
                value={settings.fallbackSupervisors} onSearch={text => users.searchPeople(text)} suggestions={supervisors.data}
                error={form.hasError('auto_assignment', 'fallbackSupervisors') ? strings.fallbackPeopleRequired : undefined}
                onChange={fallbackSupervisors => form.change('auto_assignment', { fallbackSupervisors })} />
            )}
            <NumberInput label={strings.assignmentMax} hint={strings.assignmentMaxHint} value={toField(settings.maxTicketsPerAgent)} min={1}
              error={form.hasError('auto_assignment', 'maxTicketsPerAgent') ? format(strings.numberFrom, 1) : undefined}
              onChange={value => form.change('auto_assignment', { maxTicketsPerAgent: value ?? NaN })} />
          </div>
        </>
      )}
    </SettingsForm>
  );
};
