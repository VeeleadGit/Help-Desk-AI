import * as React from 'react';
import { availabilityText, Badge, formatDuration, formatNumber, formatPercent, type IColumn, slaClass, type Tone } from '../../components';
import type { AgentAvailability } from '../../domain';
import { format, supervisorStrings as text } from '../../loc';
import { type IAgentNumbers, toCsv, type Workload } from '../../rules';
import { RouteLink } from '../../shell/router';
import styles from './Supervisor.module.scss';
import { workloadText } from './texts';

const workloadTone: Record<Workload, Tone> = {
  available: 'success', busy: 'warning', overloaded: 'danger', unavailable: 'neutral', inactive: 'neutral'
};

export const AgentName: React.FC<{ row: IAgentNumbers }> = ({ row: { agent } }) => (
  <div className={styles.nameCell}>
    <RouteLink to="/reports" query={{ agent: String(agent.person.id) }} aria-label={format(text.openReport, agent.person.name)} className={styles.link}>
      {agent.person.name}
    </RouteLink>
    {agent.isActive && <span className={styles.subtle}>{availabilityText(agent.availability as AgentAvailability)}</span>}
  </div>
);

/** Work that lies with an agent now. */
export function loadColumns(): IColumn<IAgentNumbers>[] {
  const count = (key: 'waiting' | 'inProgress' | 'pending' | 'breached', header: string, isOptional?: boolean): IColumn<IAgentNumbers> => ({
    key, header, isNumber: true, isSortable: true, isOptional, render: row => formatNumber(row[key])
  });
  return [
    { key: 'name', header: text.agent, isSortable: true, render: row => <AgentName row={row} /> },
    { key: 'workload', header: text.workload, isOptional: true, render: row => <Badge tone={workloadTone[row.workload]}>{workloadText(row.workload)}</Badge> },
    { key: 'loadPercent', header: text.openNow, isSortable: true, 
      render: row => (
        <span className={styles.load}>
          {format(text.loadText, formatNumber(row.open), formatNumber(row.maxOpen), formatPercent(row.loadPercent))}
          <span className={styles.meter} aria-hidden="true"><span className={`${styles.meterFill} ${row.loadPercent >= 100 ? styles.meterFull : ''}`} style={{ width: `${Math.min(100, row.loadPercent)}%` }} /></span>
        </span>
      )
    },
    count('waiting', text.waitingToStart, true),
    count('inProgress', text.inProgress, true),
    count('pending', text.pending, true),
    count('breached', text.cardOverdue)
  ];
}

/** Work done in the period. */
export function performanceColumns(): IColumn<IAgentNumbers>[] {
  const column = (key: keyof IAgentNumbers, header: string, show: (row: IAgentNumbers) => React.ReactNode, isOptional?: boolean): IColumn<IAgentNumbers> => ({
    key, header, isNumber: true, isSortable: true, isOptional, render: show
  });
  return [
    ...loadColumns(),
    column('assignedInRange', text.received, row => formatNumber(row.assignedInRange), true),
    column('resolvedInRange', text.finished, row => formatNumber(row.resolvedInRange)),
    column('withinTat', text.within, row => formatNumber(row.withinTat), true),
    column('outOfTat', text.outOf, row => formatNumber(row.outOfTat), true),
    column('slaMetPercent', text.metDueDate, row => <strong className={slaClass(row.slaMetPercent)}>{formatPercent(row.slaMetPercent)}</strong>),
    column('averageResolutionMinutes', text.averageResolution, row => formatDuration(row.averageResolutionMinutes)),
    column('averageHandlingMinutes', text.averageHandling, row => formatDuration(row.averageHandlingMinutes), true),
    column('averageScore', text.averageScore, row => scoreText(row.averageScore), true),
    column('reopened', text.reopened, row => formatNumber(row.reopened), true)
  ];
}

export function scoreText(score: number | undefined): string {
  return score === undefined ? '-' : formatNumber(score, 1);
}

/** Missing values stay at the end in both directions, because "no data" is neither good nor bad. */
export function sortAgents(rows: readonly IAgentNumbers[], key: string, descending: boolean): IAgentNumbers[] {
  const direction = descending ? -1 : 1;
  const byName = (a: IAgentNumbers, b: IAgentNumbers): number => a.agent.person.name.localeCompare(b.agent.person.name);
  return [...rows].sort((a, b) => {
    if (key === 'name') {
      return byName(a, b) * direction;
    }
    const [first, second] = [a, b].map(row => row[key as keyof IAgentNumbers] as number | undefined);
    if (first === undefined || second === undefined) {
      return first === second ? byName(a, b) : first === undefined ? 1 : -1;
    }
    return (first - second) * direction || byName(a, b);
  });
}

/** Times are given in hours, so that a spreadsheet can calculate with them. */
export function agentsToCsv(rows: readonly IAgentNumbers[]): string {
  const hours = (minutes: number | undefined): number | undefined => minutes === undefined ? undefined : Math.round(minutes / 6) / 10;
  return toCsv(
    [
      text.agent, text.availability, text.workload, text.openNow, text.csvMaximum, text.csvLoad, text.waitingToStart, text.inProgress, text.pending,
      text.cardEscalated, text.cardOverdue, text.received, text.finished, text.csvMetDueDate, text.csvResolutionHours, text.csvHandlingHours, text.averageScore, text.reopened
    ],
    rows.map(row => [
      row.agent.person.name, availabilityText(row.agent.availability as AgentAvailability), workloadText(row.workload), row.open, row.maxOpen, row.loadPercent,
      row.waiting, row.inProgress, row.pending, row.escalated, row.breached, row.assignedInRange, row.resolvedInRange, row.slaMetPercent,
      hours(row.averageResolutionMinutes), hours(row.averageHandlingMinutes), row.averageScore, row.reopened
    ])
  );
}
