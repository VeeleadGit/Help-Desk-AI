import type { AiError, AiProblem } from '../../ai/errors';
import { formatDateTime } from '../../components';
import { aiAdminStrings as strings, format, sharedStrings } from '../../loc';

/** Sentence with cause, next step and the person who can help. */
export function problemText(problem: AiProblem): string {
  return strings[`p_${problem}` as const];
}

/** For `useAction` and <ErrorMessage>: the texts of all problems by `AppError.rule`. */
export function problemTexts(): Record<string, string> {
  const texts: Record<string, string> = {};
  const all = strings as Record<string, string>;
  Object.keys(all).filter(key => key.indexOf('p_') === 0).forEach(key => {
    texts[key.slice(2)] = all[key];
  });
  return texts;
}

/** Waiting time and references, for the line under the message. No secret and no token is ever part of an `AiError`. */
export function problemDetails(error: AiError, now: Date = new Date()): string {
  return [
    error.retryAfterSeconds !== undefined ? format(strings.waitUntil, formatDateTime(new Date(now.getTime() + error.retryAfterSeconds * 1000).toISOString())) : '',
    error.detail ?? '',
    error.backendCode ?? '',
    error.reference ? format(sharedStrings.errorReference, error.reference) : ''
  ].filter(Boolean).join(' ');
}
