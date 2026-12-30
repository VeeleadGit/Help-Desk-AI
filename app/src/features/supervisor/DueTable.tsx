import * as React from 'react';
import { DataTable, DefaultButton, EmptyState, formatDateTime, type IColumn, Modal, PrimaryButton, TextInput, useAction } from '../../components';
import type { ITicket } from '../../domain';
import { format, sharedStrings, supervisorStrings as text } from '../../loc';
import { isEscalationRunning } from '../../rules';
import type { ISlaInfo } from '../../services/contracts';
import { useServices } from '../../shell/context';
import styles from './Supervisor.module.scss';
import { dueColumn, ticketColumns } from './TicketCells';
import { useLocalPages } from './useLocalPages';

export interface IDueRow {
  ticket: ITicket;
  sla: ISlaInfo;
}

const REASON_LENGTH = 500;

/** Overdue or nearly due tickets, most urgent first, with "Escalate". */
export const DueTable: React.FC<{
  rows: readonly IDueRow[];
  /** When the rows were read: the clock that decides whether an escalation is still running. */
  readAt: string;
  label: string;
  emptyTitle: string;
  isFiltered: boolean;
  onChanged: () => void;
}> = ({ rows, readAt, label, emptyTitle, isFiltered, onChanged }) => {
  const [chosen, setChosen] = React.useState<ITicket | undefined>();
  const pages = useLocalPages(rows);
  const columns: IColumn<IDueRow>[] = [
    ...ticketColumns<IDueRow>(row => row.ticket, row => row.sla),
    dueColumn<IDueRow>(),
    {
      key: 'actions', header: text.actions, isShort: true,
      render: ({ ticket }) => isEscalationRunning(ticket, new Date(readAt))
        ? <span className={styles.subtle}>{format(text.escalatedUntil, formatDateTime(ticket.dueAt))}</span>
        : <DefaultButton text={text.escalate} ariaLabel={format(text.escalateTicket, ticket.number)} onClick={() => setChosen(ticket)} />
    }
  ];
  return (
    <>
      <DataTable label={label} items={pages.items} paging={pages.paging} columns={columns} getKey={row => row.ticket.id}
        isHighlighted={row => row.sla.state === 'Breached'}
        empty={isFiltered
          ? <EmptyState icon="Search" title={text.noMatch} text={text.noMatchHint} />
          : <EmptyState icon="Completed" title={emptyTitle} text=" " />} />
      {chosen && <EscalateDialog ticket={chosen} onClose={() => setChosen(undefined)} onDone={() => {
        setChosen(undefined);
        onChanged();
      }} />}
    </>
  );
};

const EscalateDialog: React.FC<{ ticket: ITicket; onClose: () => void; onDone: () => void }> = ({ ticket, onClose, onDone }) => {
  const { tickets } = useServices();
  const { isBusy, run } = useAction();
  const [reason, setReason] = React.useState('');
  const escalate = (): Promise<unknown> => run(() => tickets.escalate(ticket.id, reason), {
    success: updated => format(text.escalateDone, updated.number, formatDateTime(updated.dueAt)),
    onSuccess: onDone
  });
  return (
    <Modal title={format(text.escalateTitle, ticket.number)} text={`${ticket.title}. ${text.escalateText}`} isOpen isBusy={isBusy} onClose={onClose} size="small" footer={
      <>
        <PrimaryButton text={text.escalate} onClick={escalate} disabled={isBusy} />
        <DefaultButton text={sharedStrings.cancel} onClick={onClose} disabled={isBusy} />
      </>
    }>
      <TextInput label={text.escalateReason} hint={text.escalateReasonHint} value={reason} onChange={setReason} isMultiline rows={3} maxLength={REASON_LENGTH} disabled={isBusy} />
    </Modal>
  );
};
