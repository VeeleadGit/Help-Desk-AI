import * as React from 'react';
import {
  Badge, DataTable, DefaultButton, EmptyState, errorText, FilterBar, formatNumber, type IColumn, InlineMessage, useAction, useConfirm
} from '../../components';
import { AppError, type IBulkResult } from '../../domain';
import { format, plural, sharedStrings, supervisorStrings as text } from '../../loc';
import type { ITicketService } from '../../services/contracts';
import { useServices } from '../../shell/context';
import styles from './Supervisor.module.scss';
import { useLocalPages } from './useLocalPages';
import { ticketColumns } from './TicketCells';

export type WaitingRow = Awaited<ReturnType<ITicketService['listStalePending']>>[0];

const stageText = (stage: WaitingRow['stage']): string => (text as Readonly<Record<string, string>>)[`stage${stage}`];
const waitingText = (hours: number): string =>
  hours < 48 ? format(text.waitingHours, formatNumber(hours)) : format(text.waitingDays, formatNumber(Math.floor(hours / 24)));

/** Tickets whose requester has not answered for too long. A supervisor decides; the app closes nothing by itself. */
export const WaitingTable: React.FC<{ rows: readonly WaitingRow[]; isFiltered: boolean; onChanged: () => void }> = ({ rows, isFiltered, onChanged }) => {
  const { tickets } = useServices();
  const confirm = useConfirm();
  const { isBusy, run } = useAction();
  const [selected, setSelected] = React.useState<(number | string)[]>([]);
  const [failures, setFailures] = React.useState<{ title: string; lines: string[] } | undefined>();
  const pages = useLocalPages(rows);

  // Rows that a filter hides are not touched, even when they were selected before.
  const chosen = rows.filter(row => selected.indexOf(row.ticket.id) >= 0);
  const closable = chosen.filter(row => row.stage === 'close');

  const work = async (items: readonly WaitingRow[], action: (ids: number[]) => Promise<IBulkResult>, title: string, question: string, confirmText: string, isDanger: boolean): Promise<void> => {
    if (!(await confirm({ title, text: question, confirmText, isDanger }))) {
      return;
    }
    setFailures(undefined);
    await run(() => action(items.map(row => row.ticket.id)), {
      success: result => (result.succeeded.length ? plural(result.succeeded.length, sharedStrings.bulkDoneOne, sharedStrings.bulkDone) : undefined),
      onSuccess: ({ failed }) => {
        const numberOf = (id: number): string => rows.find(row => row.ticket.id === id)?.ticket.number ?? String(id);
        setFailures(failed.length === 0 ? undefined : {
          title: format(sharedStrings.bulkFailed, failed.length, items.length),
          lines: failed.map(item => format(text.bulkProblem, numberOf(item.id), errorText(new AppError(item.code, '', { rule: item.message }))))
        });
        // Failed rows stay selected, so that the step can be repeated.
        setSelected(failed.map(item => item.id));
        onChanged();
      }
    });
  };

  const columns: IColumn<WaitingRow>[] = [
    ...ticketColumns<WaitingRow>(row => row.ticket),
    { key: 'waiting', header: text.waitingSince, isNumber: true, render: row => waitingText(row.pendingHours) },
    { key: 'stage', header: text.nextStep, render: row => <Badge tone={row.stage === 'close' ? 'warning' : 'neutral'}>{stageText(row.stage)}</Badge> }
  ];

  return (
    <>
      <p className={styles.hint}>{text.waitingHint}</p>
      {failures && (
        <InlineMessage kind="error" onDismiss={() => setFailures(undefined)}>
          {failures.title}
          <ul>{failures.lines.map(line => <li key={line}>{line}</li>)}</ul>
        </InlineMessage>
      )}
      {rows.length > 0 && (
        <FilterBar label={text.actions}>
          <DefaultButton iconProps={{ iconName: 'Mail' }} text={text.remind} disabled={isBusy || chosen.length === 0}
            onClick={() => work(chosen, ids => tickets.remindPending(ids), plural(chosen.length, text.remindTitleOne, text.remindTitle), text.remindText, text.remind, false)} />
          <DefaultButton iconProps={{ iconName: 'Cancel' }} text={text.closeSelected} disabled={isBusy || closable.length === 0}
            title={closable.length === 0 ? text.closeOnlyDue : undefined}
            onClick={() => work(closable, ids => tickets.closeStalePending(ids), plural(closable.length, text.closeTitleOne, text.closeTitle), text.closeText, text.closeSelected, true)} />
          <span aria-live="polite">{format(sharedStrings.itemsSelected, chosen.length)}</span>
        </FilterBar>
      )}
      <DataTable label={text.cardWaiting} items={pages.items} paging={pages.paging} columns={columns} getKey={row => row.ticket.id} getName={row => row.ticket.number}
        selected={selected} onSelect={setSelected}
        empty={isFiltered
          ? <EmptyState icon="Search" title={text.noMatch} text={text.noMatchHint} />
          : <EmptyState icon="Completed" title={text.waitingNone} text={text.waitingNoneHint} />} />
    </>
  );
};
