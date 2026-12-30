import * as React from 'react';
import type { AppError, TicketSortField } from '../../domain';
import { DataTable, type IColumn, IconButton, TatShort, TicketName, When } from '../../components';
import { format, requesterStrings } from '../../loc';
import type { ITicketRow } from './loadTickets';
import { progressText, RequesterStatus } from './progress';
import type { IPins } from './usePins';

export interface ITicketTableProps {
  label: string;
  rows: readonly ITicketRow[];
  pins: IPins;
  isLoading?: boolean;
  error?: AppError;
  onRetry?: () => void;
  empty?: React.ReactNode;
  sort?: { key: TicketSortField; descending: boolean };
  onSort?: (key: TicketSortField, descending: boolean) => void;
  paging?: { page: number; hasNext: boolean; next: () => void; previous: () => void };
}

/** Own tickets with a pin button. For "My tickets". */
export const TicketTable: React.FC<ITicketTableProps> = ({ rows, pins, onSort, ...table }) => {
  // Column keys are the names of the sort fields.
  const columns: IColumn<ITicketRow>[] = [
    {
      key: 'title', header: requesterStrings.columnSubject, isSortable: true, isRowHeader: true, width: '34%',
      render: ({ ticket, isPinned }) => (
        <TicketName ticket={ticket} isPinned={isPinned} meta={progressText(ticket)} />
      )
    },
    { key: 'status', header: requesterStrings.columnStatus, isSortable: true, render: ({ ticket }) => <RequesterStatus ticket={ticket} /> },
    { key: 'tat', header: requesterStrings.columnTat, render: ({ sla }) => <TatShort sla={sla} /> },
    { key: 'category', header: requesterStrings.columnCategory, isOptional: true, render: ({ ticket }) => ticket.categoryName || '-' },
    { key: 'createdAt', header: requesterStrings.columnCreated, isShort: true, isSortable: true, isOptional: true, render: ({ ticket }) => <When value={ticket.createdAt} /> },
    { key: 'modifiedAt', header: requesterStrings.columnUpdated, isShort: true, isSortable: true, isOptional: true, render: ({ ticket }) => <When value={ticket.modifiedAt} /> },
    {
      key: 'pin', header: requesterStrings.columnPin, width: '48px',
      render: ({ ticket, isPinned }) => {
        const label = format(isPinned ? requesterStrings.unpin : requesterStrings.pin, ticket.number);
        return (
          <IconButton iconProps={{ iconName: isPinned ? 'PinnedSolid' : 'Pin' }} title={label} ariaLabel={label}
            disabled={pins.isBusy} onClick={() => pins.toggle(ticket.id)} />
        );
      }
    }
  ];
  return (
    <DataTable {...table} items={rows} columns={columns} getKey={row => row.ticket.id} getName={row => row.ticket.number}
      onSort={onSort && ((key, descending) => onSort(key as TicketSortField, descending))} />
  );
};
