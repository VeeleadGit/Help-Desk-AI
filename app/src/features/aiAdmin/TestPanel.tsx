import { Spinner } from '@fluentui/react';
import * as React from 'react';
import type { ConnectionTest, TestPart } from '../../ai/contract';
import { Badge, formatDateTime, FormButtons, InlineMessage, PrimaryButton, type Tone } from '../../components';
import { aiAdminStrings as strings, format } from '../../loc';
import { useAi } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { CopyButton, useAiAction } from './parts';
import type { IStepProps } from './SetupSteps';
import { ChangeButton } from './useRun';

const tones: Record<TestPart['result'], Tone> = { ok: 'success', warning: 'warning', failed: 'danger', skipped: 'neutral' };
const texts = (): Record<string, string | undefined> => strings as Record<string, string | undefined>;
type ShownPart = Pick<TestPart, 'part' | 'result' | 'code' | 'fix_owner' | 'detail'>;

/** Test of each part and the button that saves. Unknown parts and codes of a newer backend are shown, never hidden. */
export const TestPanel: React.FC<IStepProps> = ({ overview, onChanged }) => {
  const { admin } = useAi();
  const test = useAiAction();
  const save = useAiAction();
  const [fresh, setFresh] = React.useState<ConnectionTest | undefined>();
  const { lastTest, info } = overview;
  const overall = fresh?.overall ?? lastTest?.overall;
  const parts: ShownPart[] | undefined = fresh?.parts ?? lastTest?.parts;
  const isAdmin = fresh?.caller_is_admin ?? lastTest?.callerIsAdmin;
  const canTest = !!info.connection && info.status !== 'none' && (info.status !== 'invalid' || info.problem === 'backend_too_old');
  const details = (): string => JSON.stringify(fresh ?? lastTest, null, 2);
  return (
    <div>
      <div className={styles.buttons}>
        <PrimaryButton text={strings.testButton} disabled={test.isBusy || !canTest}
          onClick={() => test.run(claims => admin.testConnection({ claims }), { onSuccess: result => { setFresh(result); onChanged(); } })} />
        {test.isBusy && <Spinner label={strings.testRunning} labelPosition="right" ariaLive="polite" />}
      </div>
      {test.message}
      {lastTest && <p className={styles.details}>{format(strings.testLast, formatDateTime(lastTest.at), lastTest.by)}</p>}
      {overall && parts && !test.isBusy && !test.error && (
        <>
          <InlineMessage kind={overall === 'ok' ? 'success' : overall === 'warning' ? 'warning' : 'error'}>{texts()[`overall_${overall}`] ?? strings.overall_failed}</InlineMessage>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead><tr><th scope="col">{strings.colPart}</th><th scope="col">{strings.colResult}</th><th scope="col">{strings.colMeaning}</th><th scope="col">{strings.colOwner}</th></tr></thead>
              <tbody>
                {parts.map(item => (
                  <tr key={item.part}>
                    <th scope="row">{texts()[`part_${item.part}`] ?? item.part}</th>
                    <td><Badge tone={tones[item.result] ?? 'warning'}>{texts()[`result_${item.result}`] ?? item.result}</Badge></td>
                    <td>
                      {texts()[`t_${item.code}`] ?? strings.t_unknown}
                      {item.detail && <div className={styles.details}>{item.detail}</div>}
                      {item.code !== 'ok' && <div className={styles.details}>{item.code}</div>}
                    </td>
                    <td>{item.fix_owner ? texts()[`owner_${item.fix_owner}`] ?? item.fix_owner : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {isAdmin === false && (
            <>
              <InlineMessage kind="warning">{strings.testNotAdmin}</InlineMessage>
              <div className={styles.buttons}><ChangeButton kind="administrator" text={strings.makeAdmin} success={strings.makeAdminDone} overview={overview} onChanged={onChanged} /></div>
            </>
          )}
          <div className={styles.buttons}><CopyButton label={strings.testCopy} text={details} /></div>
        </>
      )}
      {save.message}
      {info.status === 'waiting' && (
        <FormButtons>
          <PrimaryButton text={strings.testSave} disabled={save.isBusy || test.isBusy || !(overall === 'ok' || overall === 'warning')}
            onClick={() => save.run(() => admin.saveConnection(), { success: strings.testSaved, onSuccess: onChanged })} />
        </FormButtons>
      )}
    </div>
  );
};
