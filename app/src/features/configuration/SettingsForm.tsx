import * as React from 'react';
import { AsyncView, DefaultButton, FormButtons, InlineMessage, PrimaryButton } from '../../components';
import type { SettingKey } from '../../domain';
import { configurationStrings as strings, sharedStrings } from '../../loc';
import styles from './Configuration.module.scss';
import type { ISettingsForm, SettingValues } from './useSettingsForm';

/** Frame of every page with settings: loading, error, conflict, and the buttons at the end. */
export function SettingsForm<K extends SettingKey>({ form, children }: {
  form: ISettingsForm<K>;
  children: (values: SettingValues<K>) => React.ReactNode;
}): React.ReactElement {
  const { state, values, isDirty, canSave, isBusy, hasConflict } = form;
  return (
    <AsyncView state={state}>
      {() => (
        <form className={styles.form} noValidate onSubmit={event => {
          event.preventDefault();
          form.save().catch(() => undefined);
        }}>
          {values && children(values)}
          <div className={styles.saveBar}>
            {hasConflict && (
              <InlineMessage kind="error">
                {strings.conflict}{' '}<button type="button" className={styles.linkButton} onClick={form.reload}>{strings.loadSaved}</button>
              </InlineMessage>
            )}
            <FormButtons>
              <PrimaryButton type="submit" text={sharedStrings.save} disabled={!canSave || isBusy} />
              <DefaultButton text={strings.reset} disabled={!isDirty || isBusy} onClick={form.reset} />
              <span role="status" className={styles.unsaved}>{isDirty ? strings.unsaved : ''}</span>
            </FormButtons>
          </div>
        </form>
      )}
    </AsyncView>
  );
}
