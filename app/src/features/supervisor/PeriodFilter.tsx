import * as React from 'react';
import { DateInput, DefaultButton, formatDateTime, InlineMessage, Segments, SelectInput } from '../../components';
import { format, sharedStrings, supervisorStrings as text } from '../../loc';
import type { IReport } from '../../services/contracts';
import styles from './Supervisor.module.scss';
import { periodText } from './texts';
import type { IPeriodState } from './useFilters';

const MAX_SEGMENTS = 6;

/** Choice of a period, with two date fields for "Choose dates". Belongs into a <FilterBar>. */
export const PeriodFilter: React.FC<{ period: IPeriodState }> = ({ period }) => {
  const { choice, isValid, options, change } = period;
  const choices = options.map(key => ({ key, text: periodText(key) }));
  return (
    <>
      {options.length <= MAX_SEGMENTS
        ? <Segments label={text.period} value={choice.key} options={choices} onChange={key => change({ key })} />
        : <SelectInput label={text.period} value={choice.key} options={choices} onChange={key => change({ key })} />}
      {choice.key === 'custom' && (
        <div className={styles.dates}>
          <DateInput label={text.periodFrom} value={choice.from} max={choice.to} onChange={from => change({ ...choice, from })} />
          <DateInput label={text.periodTo} value={choice.to} min={choice.from} onChange={to => change({ ...choice, to })}
            error={isValid ? undefined : text.periodInvalid} />
        </div>
      )}
    </>
  );
};

export const RefreshButton: React.FC<{ onClick: () => void; disabled?: boolean }> = ({ onClick, disabled }) => (
  <DefaultButton iconProps={{ iconName: 'Refresh' }} text={sharedStrings.refresh} onClick={onClick} disabled={disabled} />
);

/** Says when figures are too low, and how old they are. Every screen with figures shows it. */
export const ReportInfo: React.FC<{ reports: (Pick<IReport<unknown>, 'isComplete' | 'readAt'> | undefined)[] }> = ({ reports }) => {
  const known = reports.filter((report): report is IReport<unknown> => !!report);
  if (known.length === 0) {
    return null;
  }
  const oldest = known.map(report => report.readAt).sort()[0];
  return (
    <>
      {known.some(report => !report.isComplete) && <InlineMessage kind="warning">{text.incomplete}</InlineMessage>}
      <p className={styles.hint}>{format(text.readAt, formatDateTime(oldest))}</p>
    </>
  );
};
