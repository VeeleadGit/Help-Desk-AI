import { formatNumber, formatPercent } from '../../components';
import { AUDIT_ACTIONS, type AuditAction } from '../../domain';
import { format, plural, supervisorStrings } from '../../loc';
import type { QualityOutcome, Workload } from '../../rules';
import type { PeriodKey } from './periods';

const table = supervisorStrings as Readonly<Record<string, string>>;

export function periodText(key: PeriodKey): string {
  return table[`period${key.charAt(0).toUpperCase()}${key.slice(1)}`];
}
export function workloadText(workload: Workload): string {
  return table[`workload${workload}`];
}
export function outcomeText(outcome: QualityOutcome): string {
  return table[`outcome_${outcome}`];
}
/** "Approved / Published" has the text `action_ApprovedPublished`. An unknown action is shown as it is stored. */
export function auditActionText(action: AuditAction): string {
  return table[`action_${action.replace(/[^A-Za-z]/g, '')}`] ?? action;
}
/** "12 (30%)" */
export function withShare(count: number, total: number): string {
  return total > 0
    ? format(supervisorStrings.shareText, formatNumber(count), formatPercent(Math.round((count / total) * 100))) : formatNumber(count);
}

export function answersText(count: number): string {
  return plural(count, supervisorStrings.satisfactionAnswer, supervisorStrings.satisfactionAnswers);
}

export type AuditSource = 'tickets' | 'knowledge' | 'configuration';

const KNOWLEDGE: readonly AuditAction[] = [
  'Draft Created', 'Submitted for Approval', 'Approved / Published', 'Rejected / Returned', 'Edited', 'Version Restored',
  'Withdrawn', 'Article Deleted'
];

/** Actions of one area, in the order of the domain list. */
export function auditActionsOf(source: AuditSource | undefined, configuration: readonly AuditAction[]): AuditAction[] {
  return AUDIT_ACTIONS.filter(action => {
    const area: AuditSource = configuration.indexOf(action) >= 0 ? 'configuration' : KNOWLEDGE.indexOf(action) >= 0 ? 'knowledge' : 'tickets';
    return !source || area === source;
  });
}
