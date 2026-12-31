import * as React from 'react';
import { DataTable, EmptyState, type IColumn, PersonCell, PriorityBadge, StatusBadge, TabbedCard, TatShort, TicketName, useAsync } from '../../components';
import type { ITicket } from '../../domain';
import { agentStrings as strings } from '../../loc';
import type { ISlaInfo } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { roleQuery, type QueueName } from './queues';

const SHOWN = 8;

export interface IWorkRow {
  ticket: ITicket;
  sla: ISlaInfo;
}

export interface IWorkTab {
  key: string;
  label: string;
  count?: number;
  /** Rows that the page has read already. Without them the queue is read. */
  rows?: readonly IWorkRow[];
  queue: QueueName;
  /** Where "View all" leads. */
  to: string;
  query?: Record<string, string>;
  /** What the list is for, when it is empty. */
  empty?: { title: string; text: string };
}

/** The work of the day in one card: a few lists as tabs, the most urgent ticket first. */
export const WorkList: React.FC<{ label: string; tabs: readonly IWorkTab[]; version?: number }> = ({ label, tabs, version = 0 }) => {
  const { services, role, user } = useApp();
  const [key, setKey] = React.useState(tabs[0].key);
  const tab = tabs.find(item => item.key === key) ?? tabs[0];
  const list = useAsync(async () => {
    if (tab.rows) {
      return undefined;
    }
    // None of these lists depends on the time, so any date will do.
    const { items } = await services.tickets.query({ ...roleQuery(tab.queue, role, { me: user.person, now: new Date() }), sortBy: 'dueAt', pageSize: SHOWN });
    const sla = await services.tickets.getSlaMap(items);
    return items.map(ticket => ({ ticket, sla: sla[ticket.id] }));
  }, [services, role, tab.key, version, !!tab.rows]);
  const rows = tab.rows ?? list.data ?? [];
  const columns: IColumn<IWorkRow>[] = [
    {
      key: 'title', header: strings.columnTicket, width: '42%', isRowHeader: true,
      render: ({ ticket }) => <TicketName ticket={ticket} meta={[ticket.requester.name, ticket.categoryName].filter(Boolean).join(' · ')} />
    },
    { key: 'status', header: strings.columnStatus, isOptional: true, render: ({ ticket }) => <StatusBadge status={ticket.status} /> },
    { key: 'priority', header: strings.columnPriority, isOptional: true, render: ({ ticket }) => <PriorityBadge priority={ticket.priority} /> },
    { key: 'due', header: strings.columnDue, render: ({ sla }) => <TatShort sla={sla} /> },
    { key: 'agent', header: strings.columnAgent, isOptional: true, render: ({ ticket }) => <PersonCell person={ticket.assignedAgent} /> }
  ];
  return (
    <TabbedCard label={label} value={tab.key} onChange={setKey} tabs={tabs.map(item => ({ key: item.key, text: item.label, count: item.count }))}
      link={<RouteLink to={tab.to} query={tab.query}>{strings.showAll}</RouteLink>}>
      <DataTable label={tab.label} items={[...rows].slice(0, SHOWN)} columns={columns} getKey={row => row.ticket.id} isLoading={!tab.rows && list.isLoading}
        error={tab.rows ? undefined : list.error} onRetry={list.reload} isHighlighted={row => row.sla?.state === 'Breached'}
        empty={<EmptyState icon="Completed" title={tab.empty?.title ?? strings.empty} text={tab.empty?.text ?? ''} />} />
    </TabbedCard>
  );
};
