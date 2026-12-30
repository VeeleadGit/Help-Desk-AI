import type { IPerson } from '../../domain';
import { firstTrust, type ICopiedFields, nextTrust, REQUESTER_STATUS_CHANGES } from '../../rules/provenance';
import type { IFieldChange, ITrustedFields } from '../contracts';

/** One version of a list item as SharePoint gives it: person and lookup columns are objects with `LookupId`. */
export interface IVersionRow {
  VersionId: number;
  Created?: string;
  Modified?: string;
  Editor?: { LookupId?: number; LookupValue?: string; Email?: string };
  [column: string]: unknown;
}

/** What a requester's own browser never changes after the ticket was created. */
const STAFF_COLUMNS = [
  'Priority', 'Requester', 'RequesterEmail', 'RaisedFor', 'ResolutionNotes', 'MergedIntoTicketID', 'PublicThread'
];
/** Empty when the app creates a ticket. `Requester` is judged by the services, which know the tickets raised by staff. */
const EMPTY_AT_CREATION = ['RaisedFor', 'ResolutionNotes', 'MergedIntoTicketID', 'PublicThread'];
/** Number of version 1.0. When it is missing, SharePoint has removed old versions. */
const FIRST_VERSION = 512;
/** The first automatic assignment belongs to the creation, also when it is written a moment later. */
const CREATION_MS = 5 * 60000;

/**
 * Changes that the creator of a ticket made to service columns directly in SharePoint. The app itself never does these,
 * so staff see them with a warning (security review, SEC-5). It is a hint, not a proof.
 */
export function findRequesterChanges(versions: IVersionRow[], creator: IPerson): IFieldChange[] {
  const ordered = [...versions].sort((a, b) => a.VersionId - b.VersionId);
  const createdAt = Date.parse(timeOf(ordered[0]));
  const changes: IFieldChange[] = [];
  if (ordered[0]?.VersionId === FIRST_VERSION) {
    EMPTY_AT_CREATION.filter(field => toText(ordered[0][field])).forEach(field => {
      changes.push({ field, oldValue: '', newValue: toText(ordered[0][field]), at: timeOf(ordered[0]), by: creator });
    });
  }
  for (let index = 1; index < ordered.length; index++) {
    const before = ordered[index - 1];
    const after = ordered[index];
    if (after.Editor?.LookupId !== creator.id) {
      continue;
    }
    const at = timeOf(after);
    const add = (field: string): void => {
      changes.push({ field, oldValue: toText(before[field]), newValue: toText(after[field]), at, by: creator });
    };
    const hasChanged = (field: string): boolean => toText(before[field]) !== toText(after[field]);
    STAFF_COLUMNS.filter(hasChanged).forEach(add);
    const isStatusChanged = hasChanged('Status');
    if (isStatusChanged && REQUESTER_STATUS_CHANGES.indexOf(`${toText(before.Status)}>${toText(after.Status)}`) < 0) {
      add('Status');
    }
    // The due date moves only together with a status: escalate and reopen.
    if (hasChanged('SLADueDate') && !isStatusChanged) {
      add('SLADueDate');
    }
    const isFirstAssignment = !toText(before.AssignedAgent) && Date.parse(at) - createdAt < CREATION_MS;
    if (hasChanged('AssignedAgent') && !isFirstAssignment) {
      add('AssignedAgent');
    }
  }
  return changes;
}

/** Goes through the versions, oldest first, and says who wrote the present status, solution and agent. */
export function findTrust(versions: IVersionRow[], creator: IPerson): ITrustedFields {
  const ordered = [...versions].sort((a, b) => a.VersionId - b.VersionId);
  if (ordered.length === 0) {
    return { status: false, solution: false, agent: false };
  }
  const createdAt = Date.parse(timeOf(ordered[0]));
  let before = copiedFields(ordered[0]);
  let trust = firstTrust(before);
  ordered.slice(1).forEach(version => {
    const after = copiedFields(version);
    trust = nextTrust(trust, before, after, version.Editor?.LookupId === creator.id, Date.parse(timeOf(version)) - createdAt < CREATION_MS);
    before = after;
  });
  return trust;
}

function copiedFields(version: IVersionRow): ICopiedFields {
  return { status: toText(version.Status), solution: toText(version.ResolutionNotes), agent: toText(version.AssignedAgent) };
}

function timeOf(version: IVersionRow | undefined): string {
  // `Modified` is the time of this version; `Created` is that of the item in some answers and of the version in others.
  return version?.Modified ?? version?.Created ?? '';
}

function toText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'object') {
    const { LookupId, LookupValue } = value as { LookupId?: number; LookupValue?: string };
    return LookupId ? LookupValue || String(LookupId) : '';
  }
  return String(value);
}
