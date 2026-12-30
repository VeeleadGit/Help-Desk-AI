import { withoutTopic } from '../askRequest';
import type { AskResponse } from '../contract';
import type { ISourceView, TurnResult } from './types';

/** Unknown values count as "nothing found": the app never claims more than the contract lets it know. */
export function readAnswer(response: AskResponse, sharePointOrigin: string, attachmentSummary?: string): TurnResult {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const sources = (Array.isArray(response.sources) ? response.sources : [])
    .filter(source => typeof source?.ref === 'number' && !!text(source.title))
    .slice(0, 5)
    .map<ISourceView>(source => ({
      ref: source.ref, title: source.title, url: isOwnAddress(text(source.url), sharePointOrigin) ? source.url : undefined, lastModified: source.last_modified
    }));
  const clean: AskResponse & { attachment_summary?: string } = {
    ...response,
    answer: text(response.answer), subject: withoutTopic(text(response.subject)), description: withoutTopic(text(response.description)),
    category: text(response.category), subcategory: text(response.subcategory),
    attachment_summary: attachmentSummary,
    follow_up_questions: (Array.isArray(response.follow_up_questions) ? response.follow_up_questions : []).filter(item => !!text(item).trim()).slice(0, 3)
  };
  if (response.status === 'answered' && clean.answer.trim() && sources.length > 0) {
    return { kind: 'answer', response: clean, sources, isPartial: response.outcome === 'partly_covered' };
  }
  return { kind: response.outcome === 'blocked' ? 'blocked' : 'not_found', response: { ...clean, status: 'not_found' } };
}

export function isOwnAddress(url: string, sharePointOrigin: string): boolean {
  try {
    const address = new URL(url);
    return address.protocol === 'https:' && address.origin === new URL(sharePointOrigin).origin && !address.username;
  } catch {
    return false;
  }
}
