import { Icon } from '@fluentui/react';
import * as React from 'react';
import { AsyncView, Badge, DefaultButton, EmptyState, formatDateTime, Modal, Page, Paging, Surface, usePagedList } from '../../components';
import type { IErrorEntry } from '../../domain';
import { adminStrings as strings, format, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Admin.module.scss';

const codeText = (code: string): string => (strings as Readonly<Record<string, string>>)[`code_${code}`] ?? code;

/** Faults of the app, for the owners of the site. The entries are rows of the SharePoint list HD_ErrorLog. */
const ErrorLogScreen: React.FC = () => {
  const { services: { errors }, site } = useApp();
  const list = usePagedList(request => errors.query(request), [errors]);
  const [shown, setShown] = React.useState<IErrorEntry | undefined>();
  return (
    <Page icon="Warning" title={strings.errorsTitle} subtitle={strings.errorsHint} commands={
      <>
        <DefaultButton iconProps={{ iconName: 'Refresh' }} text={sharedStrings.refresh} disabled={list.isLoading} onClick={list.reload} />
        <DefaultButton iconProps={{ iconName: 'OpenInNewWindow' }} text={strings.errorsOpenList} href={`${site.siteUrl}/Lists/HD_ErrorLog`} target="_blank" rel="noopener noreferrer" data-interception="off" />
      </>
    }>
      <Surface>
        <AsyncView state={list} isEmpty={() => list.items.length === 0} empty={<EmptyState icon="Completed" title={strings.errorsNone} text={strings.errorsNoneHint} />}>
          {() => (
            <ul className={styles.errors} aria-label={strings.errorsTitle}>
              {list.items.map(entry => (
                <li key={entry.id}>
                  {entry.screenshotUrl ? (
                    <button type="button" className={styles.shot} aria-label={format(strings.errorsViewOf, formatDateTime(entry.at))} onClick={() => setShown(entry)}>
                      <img src={entry.screenshotUrl} alt="" loading="lazy" /><span aria-hidden="true">{strings.errorsView}</span>
                    </button>
                  ) : <span className={styles.shot}><span>{strings.errorsNoScreenshot}</span></span>}
                  <div className={styles.errorCell}>
                    <Badge tone={entry.code === 'unexpected' ? 'danger' : 'warning'}>{codeText(entry.code)}</Badge>
                    <strong>{entry.message}</strong>
                    <span className={styles.errorFacts}>
                      <span><Icon iconName="Clock" aria-hidden />{formatDateTime(entry.at)}</span>
                      <span><Icon iconName="People" aria-hidden />{entry.by.name}</span>
                      <span><Icon iconName="Document" aria-hidden /><span className={styles.hidden}>{strings.errorsPage}: </span>{entry.page}</span>
                      <span><Icon iconName="Tag" aria-hidden /><span className={styles.hidden}>{strings.errorsVersion}: </span>{entry.appVersion || '-'}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </AsyncView>
        <Paging label={strings.errorsTitle} count={list.items.length} isLoading={list.isLoading} paging={list} />
      </Surface>
      <p className={styles.note}>{strings.errorsPrivacy}</p>
      {shown && (
        <Modal title={codeText(shown.code)} text={`${shown.by.name}, ${formatDateTime(shown.at)}`} isOpen size="large" onClose={() => setShown(undefined)}
          footer={<DefaultButton text={sharedStrings.close} onClick={() => setShown(undefined)} />}>
          <p>{shown.message}</p>
          <img className={styles.screenshot} src={shown.screenshotUrl} alt={format(strings.errorsViewOf, formatDateTime(shown.at))} />
          <p className={styles.note}>
            {strings.errorsPage}: {shown.page} · {strings.errorsVersion}: {shown.appVersion}{shown.reference ? ` · ${strings.errorsReference}: ${shown.reference}` : ''}
            <br />{strings.errorsBrowser}: {shown.browser}
          </p>
        </Modal>
      )}
    </Page>
  );
};
export default ErrorLogScreen;
