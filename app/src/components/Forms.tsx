import { Dropdown, type ITextFieldStyles, TextField, Toggle, Icon } from '@fluentui/react';
import * as React from 'react';
import { plural, sharedStrings } from '../loc';
import styles from './components.module.scss';

export interface IFieldProps {
  label: string;
  isRequired?: boolean;
  hint?: string;
  /** Inside a box that has a frame already: name and hint are for screen readers only. */
  isBare?: boolean;
  /** Name and hint on the left, the control on the right. */
  isRow?: boolean;
  /** Shown under the field and read with it. */
  error?: string;
  disabled?: boolean;
}

/** Ties label, hint and error to a control that has none of its own (editor, picker, native input). */
export const FormField: React.FC<IFieldProps & {
  children: (ids: { id: string; labelId: string; describedBy: string | undefined; isInvalid: boolean }) => React.ReactNode;
}> = ({ label, isRequired, hint, error, isBare, isRow, children }) => {
  const id = `hd-field-${React.useId().replace(/:/g, '')}`;
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const control = children({ id, labelId: `${id}-label`, describedBy, isInvalid: !!error });
  return (
    <div className={isRow ? styles.fieldRow : `${styles.field} ${isBare ? styles.fieldBare : ''}`}>
      <label id={`${id}-label`} htmlFor={id} className={styles.fieldLabel}>
        {label}
        {isRequired && <span aria-hidden="true" className={styles.requiredMark}> *</span>}
      </label>
      {isRow ? <div className={styles.fieldControl}>{control}</div> : control}
      {hint && <div id={`${id}-hint`} className={styles.fieldHint}>{hint}</div>}
      {error && <div id={`${id}-error`} className={styles.fieldError} role="alert">{error}</div>}
    </div>
  );
};

/** Fluent UI writes hints in 10 pixels; all other hints of the app have 12. */
const hintStyles: Partial<ITextFieldStyles> = { description: { fontSize: 12, overflowWrap: 'anywhere' } };

export interface ITextInputProps extends IFieldProps {
  value: string;
  onChange: (value: string) => void;
  isMultiline?: boolean;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  type?: 'text' | 'email' | 'url' | 'search' | 'time';
}

export const TextInput: React.FC<ITextInputProps> = props => (
  <TextField
    label={props.label}
    required={props.isRequired}
    aria-required={props.isRequired}
    description={props.maxLength && props.value.length > props.maxLength * 0.8
      ? `${props.hint ? `${props.hint} ` : ''}${plural(props.maxLength - props.value.length, sharedStrings.characterLeft, sharedStrings.charactersLeft)}`
      : props.hint}
    errorMessage={props.error}
    disabled={props.disabled}
    value={props.value}
    onChange={(_event, value) => props.onChange(value ?? '')}
    multiline={props.isMultiline}
    rows={props.rows}
    maxLength={props.maxLength}
    placeholder={props.placeholder}
    autoComplete={props.autoComplete ?? 'off'}
    type={props.type ?? 'text'}
    styles={hintStyles}
  />
);

/** Whole numbers. `onChange` receives `undefined` while the field holds no valid number. */
export const NumberInput: React.FC<IFieldProps & {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
}> = ({ value, onChange, min, max, ...field }) => {
  const [text, setText] = React.useState(value === undefined ? '' : String(value));
  React.useEffect(() => {
    // Keep what the user typed as long as it means the same number.
    setText(current => (parseWhole(current) === value ? current : value === undefined ? current : String(value)));
  }, [value]);
  return (
    <TextField
      label={field.label}
      required={field.isRequired}
      description={field.hint}
      errorMessage={field.error}
      disabled={field.disabled}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      styles={hintStyles}
      value={text}
      onChange={(_event, next) => {
        setText(next ?? '');
        onChange(parseWhole(next ?? ''));
      }}
    />
  );
};

function parseWhole(text: string): number | undefined {
  return /^\s*-?\d+\s*$/.test(text) ? Number(text) : undefined;
}

export interface IOption<K extends string | number> {
  key: K;
  text: string;
  disabled?: boolean;
}

/** Fields in the line above a list show their name in front of the value, so that they need no label above. */
export const PillFields = React.createContext(false);

export function SelectInput<K extends string | number>(props: IFieldProps & {
  /** `undefined` shows the placeholder. */
  value: K | undefined;
  options: readonly IOption<K>[];
  onChange: (value: K) => void;
  placeholder?: string;
}): React.ReactElement {
  const isPill = React.useContext(PillFields);
  const hintId = `hd-hint-${React.useId().replace(/:/g, '')}`;
  const box = (
    <Dropdown
      label={props.label}
      required={props.isRequired}
      errorMessage={props.error}
      disabled={props.disabled}
      placeholder={props.placeholder}
      selectedKey={props.value ?? null}
      aria-describedby={props.hint ? hintId : undefined}
      dropdownWidth={isPill ? 'auto' : undefined}
      onRenderTitle={isPill ? (selected, render) => <><span className={styles.pillName}>{props.label}: </span>{render?.(selected)}</> : undefined}
      options={[...props.options]}
      onChange={(_event, option) => option && props.onChange(option.key as K)}
    />
  );
  // The hint stands below the box, as for every other field: boxes side by side then have the same height.
  return props.hint ? <div className={styles.selectField}>{box}<div id={hintId} className={styles.fieldHint}>{props.hint}</div></div> : box;
}

export function MultiSelectInput<K extends string | number>(props: IFieldProps & {
  values: readonly K[];
  options: readonly IOption<K>[];
  onChange: (values: K[]) => void;
  placeholder?: string;
}): React.ReactElement {
  return (
    <Dropdown
      label={props.label}
      required={props.isRequired}
      errorMessage={props.error}
      disabled={props.disabled}
      placeholder={props.placeholder ?? sharedStrings.all}
      multiSelect
      selectedKeys={[...props.values] as string[] | number[]}
      options={[...props.options]}
      onChange={(_event, option) => {
        if (option) {
          const key = option.key as K;
          props.onChange(option.selected ? [...props.values, key] : props.values.filter(value => value !== key));
        }
      }}
    />
  );
}

export const Switch: React.FC<IFieldProps & { checked: boolean; onChange: (checked: boolean) => void }> = props => (
  <div className={styles.field}>
    <Toggle
      label={props.label}
      checked={props.checked}
      disabled={props.disabled}
      onText={sharedStrings.yes}
      offText={sharedStrings.no}
      onChange={(_event, checked) => props.onChange(!!checked)}
      styles={{ root: { marginBottom: 0 } }}
    />
    {props.hint && <div className={styles.fieldHint}>{props.hint}</div>}
    {props.error && <div className={styles.fieldError} role="alert">{props.error}</div>}
  </div>
);

/** Calendar date as "2026-12-25". Uses the browser's own date field, which works with keyboard and screen reader. */
export const DateInput: React.FC<IFieldProps & {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  min?: string;
  max?: string;
}> = ({ value, onChange, min, max, ...field }) => (
  <FormField {...field}>
    {({ id, describedBy, isInvalid }) => (
      <input
        id={id}
        type="date"
        className={styles.nativeInput}
        value={value ?? ''}
        min={min}
        max={max}
        disabled={field.disabled}
        aria-required={field.isRequired}
        aria-invalid={isInvalid}
        aria-describedby={describedBy}
        onChange={event => onChange(event.target.value || undefined)}
      />
    )}
  </FormField>
);

/** Buttons at the end of a form. */
export const FormButtons: React.FC<{ children?: React.ReactNode }> = ({ children }) => <div className={styles.formButtons}>{children}</div>;

/** One of a few choices as tiles with a picture, or as small buttons without one. Real radio buttons, so arrow keys work. */
export function TileInput<K extends string | number>({ value, options, onChange, disabled, ...field }: IFieldProps & {
  value: K | undefined;
  /** With a `hint` the choices are wider and their text stands beside the picture. */
  options: readonly { key: K; text: string; icon?: string; hint?: string }[];
  onChange: (value: K) => void;
}): React.ReactElement {
  const name = React.useId();
  const hasIcons = options.some(option => !!option.icon);
  return (
    <FormField {...field}>
      {({ labelId, describedBy, isInvalid }) => (
        <div role="radiogroup" aria-labelledby={labelId} aria-describedby={describedBy} aria-required={field.isRequired} data-invalid={isInvalid}
          className={`${hasIcons ? styles.tiles : styles.pills} ${options.some(option => !!option.hint) ? styles.choices : ''}`}>
          {options.map(({ key, text, icon, hint }) => (
            <label key={key}>
              <input type="radio" name={name} checked={key === value} disabled={disabled} aria-invalid={isInvalid || undefined} onChange={() => onChange(key)} />
              <span>{icon && <Icon iconName={icon} aria-hidden />}{hint ? <b>{text}<small>{hint}</small></b> : text}</span>
            </label>
          ))}
        </div>
      )}
    </FormField>
  );
}
