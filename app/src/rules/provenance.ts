/**
 * Who wrote the fields that linked tickets copy from their main ticket. A requester can write every column of an own
 * ticket directly in SharePoint, so a status, solution or agent goes to other people only when staff wrote it, or when
 * it is a step that the app itself makes for the requester (security test, D1).
 */

/** Status changes that the app makes in the requester's browser: assign at creation, escalate, answer, reopen, close. */
export const REQUESTER_STATUS_CHANGES: readonly string[] = [
  'Resolved>New', 'Resolved>Closed', 'Resolved>Merged', 'New>Assigned', 'New>Escalated', 'Assigned>Escalated', 'InProgress>Escalated',
  'Pending>Escalated', 'Pending>InProgress', 'Pending>New'
];

/** The compared fields as text. */
export interface ICopiedFields {
  status: string;
  solution: string;
  agent: string;
}

/** `true`: the present value may be copied to other people's tickets. */
export interface ITrustedFields {
  status: boolean;
  solution: boolean;
  agent: boolean;
}

export const ALL_TRUSTED: Readonly<ITrustedFields> = { status: true, solution: true, agent: true };

/**
 * State of the oldest known version. A normal ticket starts as New (or Assigned) and without a solution. When older
 * versions are gone, nobody can say who wrote a solution or finished the ticket, so neither is copied.
 */
export function firstTrust(fields: ICopiedFields): ITrustedFields {
  return {
    status: ['Resolved', 'Closed', 'Merged', 'Spam'].indexOf(fields.status) < 0,
    solution: !fields.solution,
    agent: true
  };
}

/** Goes on from one version to the next. An unchanged field keeps its state, so later writes of others do not clear it. */
export function nextTrust(
  trust: ITrustedFields, before: ICopiedFields, after: ICopiedFields, isByRequester: boolean, isFirstAssignment: boolean
): ITrustedFields {
  const judge = (field: keyof ICopiedFields, isRequesterStep: () => boolean): boolean =>
    before[field] === after[field] ? trust[field] : !isByRequester || isRequesterStep();
  return {
    status: judge('status', () => trust.status && REQUESTER_STATUS_CHANGES.indexOf(`${before.status}>${after.status}`) >= 0),
    solution: judge('solution', () => !after.solution),
    agent: judge('agent', () => isFirstAssignment && !before.agent)
  };
}
