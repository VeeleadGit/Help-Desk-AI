import type { Tone } from '../../components';
import { ROLES } from '../../domain';
import { format, setupStrings as strings } from '../../loc';
import type { ISetupFinding, ISetupResult } from '../../provisioning/contracts';
import { LEVELS, ROLE_GROUP } from '../../provisioning/permissions';
import { SCHEMA } from '../../provisioning/schema';

export type PlanStatus = 'missing' | 'partly' | 'ready' | 'working' | 'failed';
export interface IPlanItem {
  /** Name in SharePoint. */
  name: string;
  title: string;
  details: string;
  status: PlanStatus;
}
export interface IPlanGroup {
  title: string;
  items: IPlanItem[];
}
/** Setup works on a list for its rights, its columns, and the columns that point to other lists. */
const LIST_ROUNDS = 3;

/** Every part of the helpdesk with its present state, as the person sees it before and during the setup. */
export function buildPlan(findings: readonly ISetupFinding[], run?: { isRunning: boolean; finished: Readonly<Record<string, number>>; result?: ISetupResult }): IPlanGroup[] {
  const statusOf = (name: string, step: string, rounds: number = 1): PlanStatus => {
    if (run?.result?.failed.some(item => item.name === step)) {
      return 'failed';
    }
    const own = findings.filter(finding => finding.name === name || finding.parent === name);
    if (own.length === 0 || run?.result || (run?.finished[step] ?? 0) >= rounds) {
      return 'ready';
    }
    if (run?.isRunning && (rounds === 1 || run.finished[step])) {
      return 'working';
    }
    return own.some(finding => finding.name === name && finding.problem === 'missing') ? 'missing' : 'partly';
  };
  return [
    {
      title: strings.planLists,
      items: SCHEMA.map(schema => ({
        name: schema.name, title: strings[`list_${schema.name}`],
        details: schema.columns.length === 1 ? strings.planListOne : format(schema.kind === 'library' ? strings.planLibrary : strings.planList, schema.columns.length),
        status: statusOf(schema.name, schema.name, LIST_ROUNDS)
      }))
    },
    {
      title: strings.planGroups,
      items: ROLES.map(role => ({ name: ROLE_GROUP[role], title: ROLE_GROUP[role], details: strings[`planGroup_${role}`], status: statusOf(ROLE_GROUP[role], 'HD-Groups') }))
    },
    {
      title: strings.planLevels,
      items: Object.keys(LEVELS).map(name => ({ name, title: name, details: strings.planLevel, status: statusOf(name, 'HD-Levels') }))
    }
  ];
}

export const planTone: Record<PlanStatus, Tone> = { missing: 'neutral', partly: 'warning', ready: 'success', working: 'info', failed: 'danger' };
export const planText = (status: PlanStatus): string => ({
  missing: strings.planMissing, partly: strings.planPartly, ready: strings.planReady, working: strings.planWorking, failed: strings.planFailed
}[status]);

export function countOpen(plan: readonly IPlanGroup[]): { open: number; all: number } {
  const items = plan.flatMap(group => group.items);
  return { open: items.filter(item => item.status !== 'ready').length, all: items.length };
}

/** A name that differs from the title is shown too, so that an administrator finds the list in SharePoint. */
export const isTechnicalName = ({ name, title }: IPlanItem): boolean => name !== title;
