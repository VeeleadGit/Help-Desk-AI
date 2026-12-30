import type { Role } from '../../domain';

/** The filters of the ticket list that was open last, so that "Back to tickets" returns to the same rows. */
const lastQuery: Partial<Record<Role, Record<string, string>>> = {};

export function rememberList(role: Role, query: Record<string, string>): void {
  lastQuery[role] = query;
}

export function lastListQuery(role: Role): Record<string, string> {
  return lastQuery[role] ?? {};
}

let auditQuery: Record<string, string> = {};
/** The filters of the audit log, for the way back from a ticket. */
export function rememberAudit(query: Record<string, string>): void {
  auditQuery = query;
}
export const lastAuditQuery = (): Record<string, string> => auditQuery;
