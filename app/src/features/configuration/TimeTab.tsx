import { Checkbox, Link } from '@fluentui/react';
import * as React from 'react';
import {
  DateInput, DefaultButton, formatDate, IconButton, InlineMessage, NumberInput, priorityText, Section, SelectInput, Switch, TextInput
} from '../../components';
import { type ISlaConfig, type ISlaTarget, type SlaTargets, TICKET_PRIORITIES, type TicketPriority } from '../../domain';
import { configurationStrings as strings, format } from '../../loc';
import { isUsableTimeZone } from '../../rules';
import { useApp } from '../../shell/context';
import type { ITabProps } from './ConfigurationScreen';
import styles from './Configuration.module.scss';
import { distinct, parseDates, toField } from './model';
import { SettingsForm } from './SettingsForm';
import { type ISettingsForm, useSettingsForm } from './useSettingsForm';

type Keys = 'sla_config' | 'sla_targets' | 'reopening' | 'escalation' | 'pending_user';
interface IPartProps {
  form: ISettingsForm<Keys>;
}

/** Working time, holidays, due dates, escalation and tickets that wait for an answer. */
export const TimeTab: React.FC<ITabProps> = ({ onSaved }) => {
  const form = useSettingsForm<Keys>(['sla_config', 'sla_targets', 'reopening', 'escalation', 'pending_user'], { onSaved });
  const minimum = (hasError: boolean): string | undefined => (hasError ? format(strings.numberFrom, 1) : undefined);
  return (
    <SettingsForm form={form}>
      {values => (
        <>
          <Section title={strings.workingTime}>
            <p className={styles.hint}>{strings.workingTimeHint}</p>
            <WorkingTime form={form} config={values.sla_config} />
          </Section>
          <Section title={strings.holidays}>
            <p className={styles.hint}>{strings.holidaysHint}</p>
            <Holidays days={values.sla_config.holidays} onChange={holidays => form.change('sla_config', { holidays })} />
          </Section>
          <Section title={strings.dueDates}>
            <p className={styles.hint}>{strings.dueDatesHint}</p>
            <Targets form={form} targets={values.sla_targets} />
          </Section>
          <Section title={strings.reopening}>
            <p className={styles.hint}>{strings.reopeningHint}</p>
            <div className={styles.fields}>
              <NumberInput label={strings.reopeningDays} value={toField(values.reopening.requesterDays)} min={1}
                error={minimum(form.hasError('reopening', 'requesterDays'))} onChange={value => form.change('reopening', { requesterDays: toCount(value) })} />
            </div>
          </Section>
          <Section title={strings.escalation}>
            <div className={styles.grid}>
              {TICKET_PRIORITIES.map(priority => (
                <Switch key={priority} label={format(strings.escalateFor, priorityText(priority))} checked={values.escalation.requesterCanEscalate[priority]}
                  onChange={value => form.change('escalation', { requesterCanEscalate: { ...values.escalation.requesterCanEscalate, [priority]: value } })} />
              ))}
            </div>
            <div className={styles.fields}>
              <NumberInput label={strings.rescheduleDays} value={toField(values.escalation.rescheduleDays)} min={1}
                error={minimum(form.hasError('escalation', 'rescheduleDays'))} onChange={value => form.change('escalation', { rescheduleDays: toCount(value) })} />
            </div>
          </Section>
          <Section title={strings.pending}>
            <div className={styles.fields}>
              <Switch label={strings.pendingEnabled} hint={strings.pendingEnabledHint} checked={values.pending_user.enabled}
                onChange={enabled => form.change('pending_user', { enabled })} />
            </div>
            <div className={styles.grid}>
              <NumberInput label={strings.reminder1} value={toField(values.pending_user.reminder1Hours)} min={1}
                error={minimum(form.hasError('pending_user', 'reminder1Hours'))} onChange={value => form.change('pending_user', { reminder1Hours: toCount(value) })} />
              <NumberInput label={strings.reminder2} value={toField(values.pending_user.reminder2Hours)} min={1}
                error={form.hasError('pending_user', 'reminder2Hours') ? strings.reminder2Error : undefined}
                onChange={value => form.change('pending_user', { reminder2Hours: toCount(value) })} />
              <NumberInput label={strings.autoClose} value={toField(values.pending_user.autoCloseHours)} min={1}
                error={form.hasError('pending_user', 'autoCloseHours') ? strings.autoCloseError : undefined}
                onChange={value => form.change('pending_user', { autoCloseHours: toCount(value) })} />
            </div>
          </Section>
        </>
      )}
    </SettingsForm>
  );
};

function toCount(value: number | undefined): number {
  return value ?? NaN;
}

/** One row per priority: first reply, solution, and whether the clock stops at night. */
const Targets: React.FC<IPartProps & { targets: SlaTargets }> = ({ form, targets }) => {
  const units = [{ key: 'minutes' as const, text: strings.unitMinutes }, { key: 'hours' as const, text: strings.unitHours }, { key: 'days' as const, text: strings.unitDays }];
  const cell = (priority: TicketPriority, kind: 'firstReply' | 'solve', name: string): React.ReactElement => {
    const target = targets[priority][kind];
    const set = (change: Partial<ISlaTarget>): void => form.change('sla_targets', { [priority]: { ...targets[priority], [kind]: { ...target, ...change } } });
    const label = format(name, priorityText(priority));
    return (
      <div className={styles.target}>
        <NumberInput label={label} value={toField(target.value)} min={1} error={form.hasError('sla_targets', `${priority}.${kind}`) ? format(strings.numberFrom, 1) : undefined}
          onChange={value => set({ value: toCount(value) })} />
        <SelectInput label={format(strings.unitFor, label)} value={target.unit} options={units} onChange={unit => set({ unit })} />
      </div>
    );
  };
  return (
    <div className={styles.targets}>
      {TICKET_PRIORITIES.map(priority => (
        <fieldset key={priority} className={styles.targetRow}>
          <legend>{priorityText(priority)}</legend>
          {cell(priority, 'firstReply', strings.firstReplyFor)}
          {cell(priority, 'solve', strings.solveFor)}
          <Switch label={format(strings.aroundTheClockFor, priorityText(priority))} checked={targets[priority].isAroundTheClock}
            onChange={isAroundTheClock => form.change('sla_targets', { [priority]: { ...targets[priority], isAroundTheClock } })} />
        </fieldset>
      ))}
    </div>
  );
};

/** Day names in the language of the browser, Monday first. */
function weekdays(cultureName: string): { day: number; name: string }[] {
  const names = new Intl.DateTimeFormat(cultureName, { weekday: 'long', timeZone: 'UTC' });
  // 4 January 2026 was a Sunday, which is day 0.
  return [1, 2, 3, 4, 5, 6, 0].map(day => ({ day, name: names.format(new Date(Date.UTC(2026, 0, 4 + day))) }));
}

const WorkingTime: React.FC<IPartProps & { config: ISlaConfig }> = ({ form, config }) => {
  const { host, site } = useApp();
  const { workStart, workEnd, workingDays } = config;
  const hasTimeError = form.hasError('sla_config', 'workStart') || form.hasError('sla_config', 'workEnd');
  return (
    <>
      <div className={styles.grid}>
        <TextInput label={strings.workStart} type="time" value={workStart} onChange={value => form.change('sla_config', { workStart: value })} />
        <TextInput label={strings.workEnd} type="time" value={workEnd} error={hasTimeError ? strings.workTimeError : undefined}
          onChange={value => form.change('sla_config', { workEnd: value })} />
      </div>
      <fieldset className={styles.group}>
        <legend>{strings.workingDays}</legend>
        <div className={styles.checks}>
          {weekdays(host.cultureName).map(({ day, name }) => (
            <Checkbox key={day} label={name} checked={workingDays.indexOf(day) >= 0}
              onChange={(_event, checked) => form.change('sla_config', {
                workingDays: checked ? [...workingDays, day].sort((a, b) => a - b) : workingDays.filter(item => item !== day)
              })} />
          ))}
        </div>
        {form.hasError('sla_config', 'workingDays') && <div role="alert" className={styles.error}>{strings.workingDaysError}</div>}
      </fieldset>
      {isUsableTimeZone(site.timeZone.id) ? (
        <p><strong>{strings.timeZone}:</strong> {site.timeZone.label} ({site.timeZone.id})<span className={styles.subtle}>{strings.timeZoneHint}</span></p>
      ) : (
        <InlineMessage kind="warning">{format(strings.timeZoneUnknown, site.timeZone.label)}</InlineMessage>
      )}
      <Link href={`${site.siteUrl}/_layouts/15/regionalsetng.aspx`} target="_blank" rel="noopener noreferrer" data-interception="off">{strings.timeZoneChange}</Link>
    </>
  );
};

const Holidays: React.FC<{ days: string[]; onChange: (days: string[]) => void }> = ({ days, onChange }) => {
  const [date, setDate] = React.useState<string | undefined>();
  const [text, setText] = React.useState('');
  const [invalid, setInvalid] = React.useState<string[]>([]);
  const today = new Date().toISOString().slice(0, 10);
  const add = (added: string[]): void => onChange(distinct([...days, ...added]).sort());
  return (
    <>
      {days.length === 0 ? <p>{strings.holidaysEmpty}</p> : (
        <ul className={styles.chips} aria-label={strings.holidays}>
          {days.map(day => (
            // Midday, so that no time zone turns it into the day before.
            <li key={day}>
              {formatDate(`${day}T12:00:00Z`)}
              <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel={format(strings.holidayRemove, formatDate(`${day}T12:00:00Z`))}
                onClick={() => onChange(days.filter(item => item !== day))} />
            </li>
          ))}
        </ul>
      )}
      <div className={styles.inline}>
        <DateInput label={strings.holidayDate} value={date} onChange={setDate} />
        <DefaultButton text={strings.holidayAdd} disabled={!date} onClick={() => {
          if (date) {
            add([date]);
            setDate(undefined);
          }
        }} />
        {days.some(day => day < today) && <DefaultButton text={strings.holidayPast} onClick={() => onChange(days.filter(day => day >= today))} />}
      </div>
      <div className={styles.fields}>
        <TextInput label={strings.holidayList} hint={strings.holidayListHint} isMultiline rows={2} value={text}
          error={invalid.length > 0 ? format(strings.holidayListError, invalid.join(', ')) : undefined}
          onChange={value => {
            setText(value);
            setInvalid([]);
          }} />
        <DefaultButton text={strings.holidayListAdd} disabled={!text.trim()} onClick={() => {
          const parsed = parseDates(text);
          add(parsed.valid);
          // What could not be used stays in the field.
          setText(parsed.invalid.join(', '));
          setInvalid(parsed.invalid);
        }} />
      </div>
    </>
  );
};
