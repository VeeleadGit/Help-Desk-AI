import { Icon } from '@fluentui/react';
import * as React from 'react';
import { AsyncView, DefaultButton, EmptyState, formatDateTime, FormButtons, priorityText, statusText, useAsync } from '../../components';
import { type AuditAction, type IAuditEntry, TICKET_PRIORITIES, TICKET_STATUSES } from '../../domain';
import { sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';
import styles from './TicketDetail.module.scss';

const PAGE = 50;

/** Text for an audit action of a ticket. Actions of other areas keep their stored name. */
export function auditActionText(action: AuditAction): string {
  return (strings as Record<string, string>)[`action${action}`] ?? action;
}

/** Statuses and priorities are stored as fixed words and shown in the language of the user. */
export function auditValueText(value: string | undefined): string {
  if (!value) {
    return strings.historyEmptyValue;
  }
  if (value === 'true' || value === 'false') {
    return value === 'true' ? sharedStrings.yes : sharedStrings.no;
  }
  const status = TICKET_STATUSES.find(item => item === value);
  const priority = TICKET_PRIORITIES.find(item => item === value);
  return status ? statusText(status) : priority ? priorityText(priority) : value;
}

/** A small picture for the kind of change. */
export function iconOf(action: AuditAction): string {
  return /^Config/.test(action) ? 'Settings' : /Assign|Taken|Delegat/i.test(action) ? 'AddFriend' : /Repl|Comment|Note/i.test(action) ? 'Message' : /File|Attach/i.test(action) ? 'Attach'
    : /Escalat/i.test(action) ? 'Warning' : /Merg|Link/i.test(action) ? 'Merge' : /Creat/i.test(action) ? 'Ticket' : /Resolv|Clos/i.test(action) ? 'Accept' : 'Sync';
}

/** The audit log of one ticket, newest first. Staff only. `version` reads it again after a change. */
export const HistoryPanel: React.FC<{ ticketId: number; version: string }> = ({ ticketId, version }) => {
  const services = useServices();
  const [older, setOlder] = React.useState<{ items: IAuditEntry[]; cursor?: string } | undefined>();
  const first = useAsync(async () => {
    const page = await services.audit.query({ ticketId, pageSize: PAGE });
    setOlder(undefined);
    return page;
  }, [services, ticketId, version]);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const cursor = older ? older.cursor : first.data?.nextCursor;
  const items = [...(first.data?.items ?? []), ...(older?.items ?? [])];

  return (
    <div>
      <AsyncView state={{ ...first, data: first.data && items }} isEmpty={list => list.length === 0} empty={<EmptyState icon="History" title={strings.historyEmpty} />}>
        {list => (
          <ol className={styles.history} aria-label={strings.tabHistory}>
            {list.map(entry => (
              <li key={entry.id}>
                <span className={styles.historyIcon} aria-hidden="true"><Icon iconName={iconOf(entry.action)} /></span>
                <div className={styles.historyText}>
                  <strong>{auditActionText(entry.action)}</strong>
                  {(entry.oldValue || entry.newValue) ? (
                    <span className={styles.historyChange}>
                      {entry.oldValue && <><span>{auditValueText(entry.oldValue)}</span><span className={styles.visuallyHidden}> {strings.historyTo} </span><i aria-hidden="true">{'\u2192'}</i></>}
                      <span>{auditValueText(entry.newValue)}</span>
                    </span>
                  ) : entry.details && <span className={styles.meta}>{entry.details}</span>}
                </div>
                <span className={styles.historyWho}>{entry.by.name}<span className={styles.meta}>{formatDateTime(entry.at)}</span></span>
              </li>
            ))}
          </ol>
        )}
      </AsyncView>
      {cursor && (
        <FormButtons>
          <DefaultButton text={sharedStrings.loadMore} disabled={isLoadingMore} onClick={() => {
            setIsLoadingMore(true);
            services.audit.query({ ticketId, pageSize: PAGE, cursor }).then(
              page => setOlder({ items: [...(older?.items ?? []), ...page.items], cursor: page.nextCursor }),
              () => first.reload()
            ).finally(() => setIsLoadingMore(false));
          }} />
        </FormButtons>
      )}
    </div>
  );
};
