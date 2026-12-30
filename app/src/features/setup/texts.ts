import type { AppError } from '../../domain';
import { format, setupStrings as strings } from '../../loc';
import type { ISetupFinding, ISetupResult } from '../../provisioning/contracts';

/** List settings that decide who sees an entry. */
const OWN_ENTRIES = ['ReadSecurity', 'WriteSecurity'];
const VISIBILITY = [...OWN_ENTRIES, 'NoCrawl', 'EnableModeration', 'DraftVersionVisibility'];

/** Does the difference let people see or change more than they should? */
export function isSecurityFinding({ area, name, problem }: ISetupFinding): boolean {
  return (area === 'permission' && problem === 'different') || (area === 'settings' && VISIBILITY.indexOf(name) >= 0);
}

export function describeFinding({ area, name, problem, parent = '' }: ISetupFinding): string {
  switch (area) {
    case 'list': return format(problem === 'missing' ? strings.finding_list_missing : strings.finding_list_different, name);
    case 'column': return format(problem === 'missing' ? strings.finding_column_missing : strings.finding_column_different, name, parent);
    case 'index': return format(strings.finding_index_missing, name, parent);
    case 'group': return format(strings.finding_group_missing, name);
    case 'permission':
      return format(/^HD_/.test(name) ? strings.finding_permission_list
        : problem === 'missing' ? strings.finding_permission_levelMissing : strings.finding_permission_levelChanged, name);
    default:
      return name === 'schemaVersion' ? strings.finding_settings_version
        : format(OWN_ENTRIES.indexOf(name) >= 0 ? strings.finding_settings_own : strings.finding_settings_list, name, parent);
  }
}

/** Security first, otherwise in the order of the check. */
export function sortFindings(findings: readonly ISetupFinding[]): ISetupFinding[] {
  return [...findings.filter(isSecurityFinding), ...findings.filter(finding => !isSecurityFinding(finding))];
}

/** Lists of another product, which setup never touches. */
export function foreignLists(findings: readonly ISetupFinding[]): string[] {
  return findings.filter(finding => finding.area === 'list' && finding.problem === 'different').map(finding => finding.name);
}

/** Name of a step for people; lists keep their internal name, so that an administrator finds them. */
export function stepText(name: string): string {
  switch (name) {
    case 'HD-Groups': return strings.step_groups;
    case 'HD-Levels': return strings.step_levels;
    case 'HD-Members': return strings.step_members;
    case 'HD-Access': return strings.step_access;
    case 'HD-Content': return strings.step_content;
    case 'schemaVersion': return strings.step_version;
    default: return /^HD-Upgrade/.test(name) ? strings.step_upgrade : format(strings.step_list, name);
  }
}

/** What the person can do about a failed step. */
export function adviceFor({ name, code }: ISetupResult['failed'][number]): string {
  switch (code) {
    case 'access_denied': return name === 'HD-Levels' ? strings.help_access_levels : strings.help_access_denied;
    case 'throttled': return strings.help_throttled;
    case 'offline': return strings.help_offline;
    case 'conflict': return strings.help_conflict;
    default: return strings.help_unexpected;
  }
}

/** Own words for failures that stop setup before the first step. */
export function setupErrorText(error: AppError): string | undefined {
  switch (error.rule) {
    case 'earlierVersion': return strings.earlierVersion;
    case 'groupsMissing': return strings.groupsMissing;
    case 'setupRunning': return strings.setupRunning;
    default: return error.code === 'access_denied' ? strings.noAccess : undefined;
  }
}
