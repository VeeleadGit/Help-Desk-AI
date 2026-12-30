/**
 * Audit entries are stored data. By decision (app/OWNERSHIP.md) they are always English, because several people read, filter and export the same rows.
 * The screen check itself causes new ones, for example when it clicks "Not spam", so they are not in the sample files.
 * The sentences come from app/src/rules/audit.ts; stored-texts.test.mjs compares them with that file.
 */
const STATUS = '(?:New|Assigned|InProgress|Pending|Escalated|Resolved|Closed|Merged|Spam)';
const STATUS_SENTENCE = new RegExp(`^Status changed from ${STATUS} to ${STATUS}\\.(?=\\s|$)`);

/** Removes the stored sentence about a status. What follows it, such as a reason, stays and is checked. Only staff may see audit entries. */
export function withoutAuditSentence(text, role) {
  return role === 'agent' || role === 'supervisor' ? text.trim().replace(STATUS_SENTENCE, '').trim() : text;
}
