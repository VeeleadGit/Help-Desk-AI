import { type IContextualMenuItem } from '@fluentui/react';
import * as React from 'react';
import {
  DefaultButton, ErrorMessage, InlineMessage, Loading, Modal, PrimaryButton, priorityText, RichTextEditor, statusText, useAction, useConfirm,
  useMessages
} from '../../components';
import { type IBulkResult, type ITicket, TICKET_PRIORITIES, type TicketStatus } from '../../domain';
import { agentStrings as strings, format, plural, sharedStrings, ticketDetailStrings } from '../../loc';
import { refNumber } from '../../rules';
import type { BulkAction } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { AssignDialog, bulkErrorText, MergeDialog, mergeMessage, useDialogAction } from '../ticketDetail';
import styles from './Agent.module.scss';
import { bulkStatuses, type QueueName } from './queues';

export interface IBulkBarProps {
  queue: QueueName;
  selected: number[];
  onSelect: (ids: number[]) => void;
  /** After any change, also a partial one. */
  onChanged: () => void;
}

/** Steps for several tickets. Each ticket is checked on its own; those that fail are named and stay selected. */
export const BulkBar: React.FC<IBulkBarProps> = ({ queue, selected, onSelect, onChanged }) => {
  const { services, role } = useApp();
  const messages = useMessages();
  const confirm = useConfirm();
  const { isBusy, run } = useAction();
  const [dialog, setDialog] = React.useState<'assign' | 'merge' | 'resolve' | undefined>();
  const [failed, setFailed] = React.useState<IBulkResult['failed']>([]);
  const count = selected.length;
  const statuses = bulkStatuses(queue, role);
  const isOpenQueue = statuses.indexOf('Pending') >= 0;
  // Agents hand over their own tickets only; free tickets are taken one by one, because each needs a category.
  const canAssign = isOpenQueue && (role === 'supervisor' || queue === 'mine');

  const show = (result: IBulkResult): void => {
    if (result.succeeded.length > 0) {
      messages.show({ kind: 'success', text: plural(result.succeeded.length, sharedStrings.bulkDoneOne, sharedStrings.bulkDone) });
    }
    setFailed(result.failed);
    onSelect(result.failed.map(item => item.id));
    onChanged();
  };
  const apply = (action: BulkAction): void => {
    run(() => services.tickets.bulk(selected, action), { onSuccess: show }).catch(() => undefined);
  };
  const ask = async (text: string, action: BulkAction, isDanger: boolean): Promise<void> => {
    if (await confirm({ title: format(strings.bulkConfirmTitle, count), text, confirmText: strings.bulkConfirmButton, isDanger })) {
      apply(action);
    }
  };
  const askStatus = (status: TicketStatus): void => {
    const text = status === 'Spam' ? format(strings.bulkConfirmSpam, count)
      : status === 'Closed' ? format(strings.bulkConfirmClose, count) : format(strings.bulkConfirmStatus, count, statusText(status));
    ask(text, { kind: 'status', status }, status === 'Spam' || status === 'Closed').catch(() => undefined);
  };
  const statusItems: IContextualMenuItem[] = statuses.map(status => ({ key: status, text: statusText(status), onClick: () => askStatus(status) }));
  const priorityItems: IContextualMenuItem[] = TICKET_PRIORITIES.map(priority => ({
    key: priority, text: priorityText(priority), onClick: () => {
      ask(format(strings.bulkConfirmPriority, count, priorityText(priority)), { kind: 'priority', priority }, false).catch(() => undefined);
    }
  }));

  return (
    <>
      {failed.length > 0 && (
        <InlineMessage kind="error" onDismiss={() => setFailed([])}>
          {strings.bulkFailedTitle}
          <ul className={styles.failures}>
            {failed.map(item => (
              <li key={item.id}><RouteLink to={`/tickets/${item.id}`}>{refNumber(item.id)}</RouteLink>: {bulkErrorText(item)}</li>
            ))}
          </ul>
        </InlineMessage>
      )}
      {count > 0 && (
        <div role="group" aria-label={strings.bulkBar} className={styles.bulkBar}>
          <span role="status">{format(sharedStrings.itemsSelected, count)}</span>
          {statusItems.length > 0 && <DefaultButton text={strings.bulkStatus} disabled={isBusy} menuProps={{ items: statusItems }} />}
          {isOpenQueue && <DefaultButton text={strings.bulkPriority} disabled={isBusy} menuProps={{ items: priorityItems }} />}
          {isOpenQueue && <DefaultButton text={strings.bulkResolve} disabled={isBusy} onClick={() => setDialog('resolve')} />}
          {canAssign && <DefaultButton text={strings.bulkAssign} disabled={isBusy} onClick={() => setDialog('assign')} />}
          {isOpenQueue && <DefaultButton text={strings.bulkMerge} disabled={isBusy} onClick={() => setDialog('merge')} />}
          <DefaultButton text={strings.bulkClear} disabled={isBusy} onClick={() => {
            onSelect([]);
            setFailed([]);
          }} />
        </div>
      )}
      {isBusy && <Loading label={format(strings.bulkWorking, count)} />}
      {dialog === 'assign' && (
        <AssignDialog title={format(strings.bulkAssignTitle, count)} onClose={() => setDialog(undefined)} onConfirm={async agent => {
          const result = await services.tickets.bulk(selected, { kind: 'assign', agent });
          setDialog(undefined);
          show(result);
        }} />
      )}
      {dialog === 'resolve' && (
        <BulkResolveDialog count={count} onClose={() => setDialog(undefined)} onConfirm={async resolutionHtml => {
          const result = await services.tickets.bulk(selected, { kind: 'resolve', resolutionHtml });
          setDialog(undefined);
          show(result);
        }} />
      )}
      {dialog === 'merge' && (
        <MergeDialog ticketIds={selected} onClose={() => setDialog(undefined)} onMerged={(primary: ITicket, result) => {
          setDialog(undefined);
          messages.show(mergeMessage(primary, result));
          onSelect([]);
          onChanged();
        }} />
      )}
    </>
  );
};

const BulkResolveDialog: React.FC<{ count: number; onClose: () => void; onConfirm: (html: string) => Promise<unknown> }> = ({ count, onClose, onConfirm }) => {
  const { isBusy, error, run } = useDialogAction();
  const [html, setHtml] = React.useState('');
  return (
    <Modal title={format(strings.bulkResolveTitle, count)} text={strings.bulkResolveText} isOpen onClose={onClose} isBusy={isBusy} footer={
      <>
        <PrimaryButton text={strings.bulkResolve} disabled={!html || isBusy} onClick={() => run(() => onConfirm(html))} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      <RichTextEditor label={ticketDetailStrings.resolveLabel} isRequired value={html} onChange={setHtml} disabled={isBusy} />
    </Modal>
  );
};
