import type { IContextualMenuItem } from '@fluentui/react';
import * as React from 'react';
import {
  Badge, Chips, DataTable, DateInput, DefaultButton, downloadText, EmptyState, formatDate, formatDateTime, type IColumn,
  InlineMessage, ListToolbar, Page, PersonCell, PriorityBadge, priorityText, RowMenu, SelectInput, StatusBadge, statusText, Surface, TatShort, TextInput, TicketName, useAction,
  useAsync, useDebounced, useMessages, usePagedList, When
} from '../../components';
import { TICKET_PRIORITIES, type ITicket, type TicketPriority, type TicketSortField, type TicketStatus } from '../../domain';
import { agentStrings as strings, format, sharedStrings, ticketDetailStrings } from '../../loc';
import type { ISlaInfo } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import { useBackToAdmin } from '../../shell/useBackToAdmin';
import { AssignDialog, rememberList, TakeOverDialog, useAgents, useAutoRefresh, useClassificationChoices } from '../ticketDetail';
import { BulkBar } from './BulkBar';
import { DelegateDialog } from './DelegateDialog';
import { printTable } from './printTickets';
import styles from './Agent.module.scss';
import {
  filteredQuery, type IQueueFilters, isFiltered, QUEUES, type QueueName, readFilters, roleQuery, statusesOf, switchQueue, withPins, writeFilters
} from './queues';

const PAGE_SIZE = 25;
const PRINT_LIMIT = 1000;
/** Pins are asked for by number, in one request. */
const MAX_PINS = 50;
/** Lists that stay small. Counting finished tickets would read thousands of rows each time. */
const COUNTED: readonly QueueName[] = ['mine', 'attention', 'unassigned', 'others', 'assigned', 'waiting', 'breached', 'open'];
const ALL = 'all';

interface IRow {
  ticket: ITicket;
  sla: ISlaInfo;
  isPinned: boolean;
}

export function queueText(queue: QueueName, isSupervisor: boolean): string {
  switch (queue) {
    case 'mine': return strings.queueMine;
    case 'unassigned': return strings.queueUnassigned;
    case 'others': return strings.queueOthers;
    case 'assigned': return strings.queueAssigned;
    case 'open': return strings.queueOpen;
    case 'breached': return strings.queueBreached;
    case 'resolved': return isSupervisor ? strings.queueResolved : strings.queueResolvedMine;
    case 'attention': return strings.queueAttention;
    case 'waiting': return strings.queueWaiting;
    case 'linked': return strings.queueLinked;
    case 'spam': return strings.queueSpam;
  }
}

/** `/tickets` for agents and supervisors. List, filters and order are in the address, so that a link shows the same rows. */
const QueueScreen: React.FC = () => {
  const backToAdmin = useBackToAdmin();
  const { role } = useApp();
  const { location, navigate } = useRouter();
  const isSupervisor = role === 'supervisor';
  const address = JSON.stringify(location.query);
  const filters = React.useMemo(() => readFilters(location.query, role), [address, role]);
  const [version, setVersion] = React.useState(0);
  const [isDelegating, setIsDelegating] = React.useState(false);
  React.useEffect(() => rememberList(role, location.query), [address, role]);

  const change = (next: Partial<IQueueFilters>): void =>
    navigate('/tickets', { query: writeFilters({ ...filters, ...next }), replace: true });
  const queues = QUEUES[isSupervisor ? 'supervisor' : 'agent'];
  const counts = useQueueCounts(queues, version);

  return (
    <Page title={strings.queueTitle} back={backToAdmin} commands={
      !isSupervisor && <DefaultButton text={strings.delegate} onClick={() => setIsDelegating(true)} />
    }>
      <Surface>
        <Chips<QueueName> label={strings.queues} value={filters.queue}
          onChange={queue => navigate('/tickets', { query: writeFilters(switchQueue(filters, queue, role)) })}
          options={queues.map(queue => ({ key: queue, text: queueText(queue, isSupervisor), count: counts[queue] }))} />
        {isSupervisor && filters.queue === 'waiting' && (
          <InlineMessage kind="info">
            {strings.waitingHint} <RouteLink to="/due-dates" query={{ tab: 'waiting' }}>{strings.waitingLink}</RouteLink>
          </InlineMessage>
        )}
        {/* Another list starts without the selection of the last one. */}
        <TicketTable key={filters.queue} filters={filters} change={change} version={version} onChanged={() => setVersion(version + 1)} />
      </Surface>
      {isDelegating && (
        <DelegateDialog onClose={() => setIsDelegating(false)} onDone={() => {
          setIsDelegating(false);
          setVersion(version + 1);
        }} />
      )}
    </Page>
  );
};
export default QueueScreen;

/** Counts of the open lists. A count that fails is left out; the list itself shows the error. */
function useQueueCounts(queues: readonly QueueName[], version: number): Partial<Record<QueueName, number>> {
  const { services, role, user } = useApp();
  const counts = useAsync(async () => {
    const now = new Date((await services.reports.getPeriod('today')).to as string);
    const result: Partial<Record<QueueName, number>> = {};
    await Promise.all(queues.map(async queue => {
      try {
        result[queue] = COUNTED.indexOf(queue) >= 0 ? await services.tickets.count(roleQuery(queue, role, { me: user.person, now })) : undefined;
      } catch {
        result[queue] = undefined;
      }
    }));
    return result;
  }, [services, role, version]);
  useAutoRefresh(counts);
  return counts.data ?? {};
}

const TicketTable: React.FC<{
  filters: IQueueFilters;
  change: (next: Partial<IQueueFilters>) => void;
  version: number;
  onChanged: () => void;
}> = ({ filters, change, version, onChanged }) => {
  const { services, role, user } = useApp();
  const { navigate } = useRouter();
  const messages = useMessages();
  const { isBusy, run } = useAction();
  const agents = useAgents();
  const [selected, setSelected] = React.useState<number[]>([]);
  const [target, setTarget] = React.useState<ITicket | undefined>();
  const printHost = React.useRef<HTMLDivElement>(null);
  const isSupervisor = role === 'supervisor';
  const { queue } = filters;
  const agent = agents.data?.find(item => item.person.id === filters.agentId)?.person;
  const datesWrong = !!filters.from && !!filters.to && filters.from > filters.to;

  const buildQuery = async (): Promise<ReturnType<typeof filteredQuery>> => {
    const now = new Date((await services.reports.getPeriod('today')).to as string);
    const range = filters.from || filters.to ? await services.reports.getRange(filters.from ?? filters.to as string, filters.to ?? filters.from as string) : undefined;
    const created = range && { from: filters.from && range.from, to: filters.to && range.to };
    return filteredQuery(filters, role, { me: user.person, now, agent, created });
  };
  // Wait for the agent list when the address names an agent; otherwise the first page would show everybody's tickets.
  const isWaitingForAgent = !!filters.agentId && !agents.data && !agents.error;
  const list = usePagedList<IRow>(async request => {
    if (isWaitingForAgent || datesWrong) {
      return { items: [] };
    }
    const query = await buildQuery();
    const pins = (await services.tickets.getPins(role).catch(() => [])).slice(0, MAX_PINS);
    const [page, pinned] = await Promise.all([
      services.tickets.query({ ...query, ...request }),
      pins.length > 0 && !request.cursor ? services.tickets.query({ ...query, ids: pins, pageSize: MAX_PINS }) : Promise.resolve({ items: [] })
    ]);
    const tickets = withPins(pinned.items, page.items, pins, request.cursor ? 2 : 1);
    const sla = await services.tickets.getSlaMap(tickets);
    return { items: tickets.map(ticket => ({ ticket, sla: sla[ticket.id], isPinned: pins.indexOf(ticket.id) >= 0 })), nextCursor: page.nextCursor };
  }, [services, role, JSON.stringify(filters), agent?.id, isWaitingForAgent], PAGE_SIZE);

  const lastVersion = React.useRef(version);
  React.useEffect(() => {
    if (lastVersion.current !== version) {
      lastVersion.current = version;
      list.reload();
    }
  }, [version, list.reload]);
  // Rows must not move under the pointer while the user chooses some.
  useAutoRefresh({ ...list, isPaused: selected.length > 0 });

  const togglePin = (row: Pick<IRow, 'ticket' | 'isPinned'>): void => {
    run(() => services.tickets.setPinned(role, row.ticket.id, !row.isPinned), { onSuccess: list.reload }).catch(() => undefined);
  };
  const take = (ticket: ITicket): void => {
    if (ticket.categoryId && ticket.subCategoryId) {
      run(() => services.tickets.takeOver(ticket.id), { success: ticketDetailStrings.taken, onSuccess: onChanged, onError: list.reload }).catch(() => undefined);
    } else {
      setTarget(ticket);
    }
  };
  const restore = (ticket: ITicket): void => {
    run(() => services.tickets.changeStatus(ticket.id, 'New'), { success: ticketDetailStrings.notSpamDone, onSuccess: onChanged, onError: list.reload }).catch(() => undefined);
  };

  const canAssign = isSupervisor && queue !== 'resolved' && queue !== 'linked' && queue !== 'spam';
  const actionsOf = ({ ticket, isPinned }: IRow): IContextualMenuItem[] => [
    { key: 'open', text: strings.openTicket, iconProps: { iconName: 'View' }, onClick: () => navigate(`/tickets/${ticket.id}`) },
    ...(canAssign ? [{
      key: 'assign', text: ticket.assignedAgent ? ticketDetailStrings.reassign : ticketDetailStrings.assign, iconProps: { iconName: 'AddFriend' }, onClick: () => setTarget(ticket)
    }] : []),
    { key: 'pin', text: isPinned ? strings.unpinTicket : strings.pinTicket, iconProps: { iconName: 'Pin' }, onClick: () => togglePin({ ticket, isPinned }) }
  ];
  const columns: IColumn<IRow>[] = [
    {
      key: 'title', header: strings.columnTicket, width: '40%', isSortable: true, isRowHeader: true,
      render: ({ ticket, isPinned }) => (
        <TicketName ticket={ticket} isPinned={isPinned} meta={[ticket.requester.name, ticket.categoryName, ticket.subCategoryName].filter(Boolean).join(' · ')}>
          {ticket.mergedCount > 0 && <Badge>{format(strings.hasLinked, ticket.mergedCount)}</Badge>}
          {ticket.mergedIntoId && <Badge>{format(strings.linkedTo, ticket.mergedIntoId)}</Badge>}
        </TicketName>
      )
    },
    { key: 'status', header: strings.columnStatus, isSortable: true, render: ({ ticket }) => <StatusBadge status={ticket.status} /> },
    { key: 'priority', header: strings.columnPriority, isSortable: true, render: ({ ticket }) => <PriorityBadge priority={ticket.priority} /> },
    ...(queue === 'spam' || queue === 'linked' ? [] : [
      { key: 'dueAt', header: strings.columnDue, isSortable: true, render: ({ sla }: IRow) => <TatShort sla={sla} /> }
    ]),
    ...(queue === 'mine' || queue === 'unassigned' ? [] : [
      { key: 'agent', header: strings.columnAgent, isOptional: true, render: ({ ticket }: IRow) => <PersonCell person={ticket.assignedAgent} /> }
    ]),
    queue === 'waiting'
      ? { key: 'waiting', header: strings.columnWaiting, render: ({ ticket }: IRow) => <When value={ticket.pendingSince} /> }
      : { key: 'createdAt', header: strings.columnCreated, isSortable: true, isOptional: true, render: ({ ticket }: IRow) => <When value={ticket.createdAt} /> },
    {
      key: 'actions', header: strings.columnActions, width: '1%',
      render: row => (
        <span className={styles.rowActions}>
          {queue === 'unassigned' && (isSupervisor
            ? <DefaultButton text={strings.bulkAssign} ariaLabel={format(ticketDetailStrings.assignTitle, row.ticket.number)} disabled={isBusy} onClick={() => setTarget(row.ticket)} />
            : <DefaultButton text={strings.take} ariaLabel={format(strings.takeOne, row.ticket.number)} disabled={isBusy} onClick={() => take(row.ticket)} />)}
          {queue === 'spam' && (
            <DefaultButton text={ticketDetailStrings.notSpam} ariaLabel={`${ticketDetailStrings.notSpam}: ${row.ticket.number}`} disabled={isBusy} onClick={() => restore(row.ticket)} />
          )}
          <RowMenu name={row.ticket.number} items={actionsOf(row)} disabled={isBusy} />
        </span>
      )
    }
  ];

  const exportCsv = (): void => {
    run(async () => {
      const report = await services.reports.exportTickets(await buildQuery());
      downloadText(format(strings.exportFile, report.readAt.slice(0, 10)), report.data);
      messages.show(report.isComplete ? { kind: 'success', text: strings.exported }
        : { kind: 'warning', text: format(strings.exportIncomplete, '20,000') });
    }).catch(() => undefined);
  };
  const print = (): void => {
    run(async () => {
      const { items, isComplete } = await services.tickets.queryAll(await buildQuery(), PRINT_LIMIT);
      const isOpened = !!printHost.current && printTable(printHost.current, queueText(queue, isSupervisor), format(strings.readAt, formatDateTime(new Date().toISOString())), [
        strings.columnTicket, strings.columnRequester, strings.columnAgent, strings.columnCategory, strings.columnPriority, strings.columnStatus,
        strings.columnCreated, ticketDetailStrings.factDue
      ], items.map(ticket => [
        format(ticketDetailStrings.title, ticket.number, ticket.title), ticket.requester.name, ticket.assignedAgent?.name ?? sharedStrings.unassigned,
        [ticket.categoryName, ticket.subCategoryName].filter(Boolean).join(', '), priorityText(ticket.priority), statusText(ticket.status),
        formatDate(ticket.createdAt), formatDate(ticket.dueAt)
      ]));
      if (!isOpened) {
        messages.show({ kind: 'warning', text: strings.printBlocked });
      } else if (!isComplete) {
        messages.show({ kind: 'warning', text: format(strings.exportIncomplete, items.length) });
      }
    }).catch(() => undefined);
  };

  return (
    <>
      <Filters filters={filters} change={change} hasAgents={isSupervisor && queue !== 'unassigned' && queue !== 'spam'} agents={agents.data ?? []}>
        <DefaultButton text={strings.tools} disabled={isBusy} menuProps={{ items: [
          { key: 'refresh', text: sharedStrings.refresh, iconProps: { iconName: 'Refresh' }, disabled: list.isLoading, onClick: onChanged },
          { key: 'export', text: sharedStrings.exportCsv, iconProps: { iconName: 'ExcelDocument' }, disabled: list.items.length === 0, onClick: exportCsv },
          { key: 'print', text: strings.print, iconProps: { iconName: 'Print' }, disabled: list.items.length === 0, onClick: print }
        ] }} />
      </Filters>
      {datesWrong && <InlineMessage kind="warning">{strings.filterDates}</InlineMessage>}
      <div ref={printHost} />
      <BulkBar queue={queue} selected={selected} onSelect={setSelected} onChanged={onChanged} />
      <DataTable label={queueText(queue, isSupervisor)} items={list.items} columns={columns} getKey={row => row.ticket.id} getName={row => row.ticket.number}
        isLoading={list.isLoading} error={list.error} onRetry={list.reload} paging={list}
        sort={{ key: filters.sortBy, descending: filters.sortDescending }}
        onSort={(key, descending) => change({ sortBy: key as TicketSortField, sortDescending: descending })}
        selected={selected} onSelect={queue === 'linked' ? undefined : keys => setSelected(keys as number[])} isHighlighted={row => row.sla?.state === 'Breached'}
        empty={<EmptyState title={isFiltered(filters) ? strings.emptyFiltered : strings.empty} text={isFiltered(filters) ? '' : strings.emptyHint} />} />
      {target && (isSupervisor ? (
        <AssignDialog title={format(target.assignedAgent ? ticketDetailStrings.reassignTitle : ticketDetailStrings.assignTitle, target.number)} current={target.assignedAgent} onClose={() => setTarget(undefined)} onConfirm={async person => {
          await services.tickets.assign(target.id, person);
          setTarget(undefined);
          messages.show({ kind: 'success', text: format(ticketDetailStrings.assignDone, person.name) });
          onChanged();
        }} />
      ) : (
        <TakeOverDialog ticket={target} onClose={() => setTarget(undefined)} onConfirm={async classification => {
          await services.tickets.takeOver(target.id, classification);
          setTarget(undefined);
          messages.show({ kind: 'success', text: ticketDetailStrings.taken });
          onChanged();
        }} />
      ))}
    </>
  );
};

/** Search and filters, and with `children` the buttons for the list. */
const Filters: React.FC<{
  filters: IQueueFilters;
  change: (next: Partial<IQueueFilters>) => void;
  hasAgents: boolean;
  agents: { person: { id: number; name: string } }[];
  children: React.ReactNode;
}> = ({ filters, change, hasAgents, agents, children }) => {
  const choices = useClassificationChoices();
  const [text, setText] = React.useState(filters.text);
  const settled = useDebounced(text);
  const written = React.useRef(filters.text);
  React.useEffect(() => {
    if (settled.trim() !== written.current) {
      written.current = settled.trim();
      change({ text: settled });
    }
  }, [settled]);
  React.useEffect(() => {
    // The address was changed from outside, for example by the menu. Typing must not be overwritten.
    if (filters.text !== written.current) {
      written.current = filters.text;
      setText(filters.text);
    }
  }, [filters.text]);
  const statuses = statusesOf(filters.queue);
  const all = { key: ALL as string | number, text: sharedStrings.all };
  const count = [filters.status, filters.priority, filters.categoryId, filters.agentId, filters.from, filters.to].filter(Boolean).length;
  const clear = (): void => {
    written.current = '';
    setText('');
    change({ status: undefined, priority: undefined, categoryId: undefined, agentId: undefined, from: undefined, to: undefined, text: '' });
  };

  return (
    <ListToolbar label={strings.filters} count={count} onClear={isFiltered(filters) ? clear : undefined} actions={children}
      search={<TextInput type="search" label={strings.filterSearch} placeholder={strings.filterSearchHint} value={text} onChange={setText} />}>
      {statuses.length > 0 && (
        <SelectInput<TicketStatus | typeof ALL> label={strings.filterStatus} value={filters.status ?? ALL} onChange={status => change({ status: status === ALL ? undefined : status })}
          options={[{ key: ALL, text: sharedStrings.all }, ...statuses.map(key => ({ key, text: statusText(key) }))]} />
      )}
      <SelectInput<TicketPriority | typeof ALL> label={strings.filterPriority} value={filters.priority ?? ALL}
        onChange={priority => change({ priority: priority === ALL ? undefined : priority })}
        options={[{ key: ALL, text: sharedStrings.all }, ...TICKET_PRIORITIES.map(key => ({ key, text: priorityText(key) }))]} />
      <SelectInput<string | number> label={strings.filterCategory} value={filters.categoryId ?? ALL}
        onChange={key => change({ categoryId: key === ALL ? undefined : Number(key) })}
        options={[all, ...(choices.data?.categories ?? []).map(item => ({ key: item.id, text: item.name }))]} />
      {hasAgents && (
        <SelectInput<string | number> label={strings.filterAgent} value={filters.agentId ?? ALL}
          onChange={key => change({ agentId: key === ALL ? undefined : Number(key) })}
          options={[all, ...agents.filter(item => item.person.id > 0).map(item => ({ key: item.person.id, text: item.person.name }))]} />
      )}
      <DateInput label={strings.filterFrom} value={filters.from} max={filters.to} onChange={from => change({ from })} />
      <DateInput label={strings.filterTo} value={filters.to} min={filters.from} onChange={to => change({ to })} />
    </ListToolbar>
  );
};
