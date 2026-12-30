import type { WorkingCalendar } from './calendar';
import { timeOf } from './calendar';
import type { IActor, RuleCheck } from './types';
import { refuse } from './status';
import { plainText, sameEmail, shorten } from './text';

export type ArticleStatus = 'Draft' | 'In Review' | 'Published' | 'Withdrawn';
export type ArticleAction =
  | 'edit' | 'submit' | 'approve' | 'reject' | 'withdraw' | 'delete' | 'restore' | 'restoreVersion';

export interface IRuleArticle {
  status: ArticleStatus;
  author: { email: string };
  publishedAt?: string;
  /** Requesters read a published version, also while a newer draft exists. */
  hasPublishedVersion?: boolean;
}

const FROM: Readonly<Record<ArticleAction, readonly ArticleStatus[]>> = {
  edit: ['Draft', 'In Review', 'Published'],
  submit: ['Draft'],
  // "Publish selected" approves files that were uploaded in SharePoint and are still drafts.
  approve: ['Draft', 'In Review'],
  reject: ['In Review'],
  // With a newer draft on top, only while a published version exists: see `checkArticleAction`.
  withdraw: ['Published', 'Draft', 'In Review'],
  delete: ['Draft', 'In Review', 'Published', 'Withdrawn'],
  restore: ['Withdrawn'],
  restoreVersion: ['Draft', 'In Review', 'Published']
};

/**
 * Agents write: they edit and submit their own drafts and propose a new draft of any published article.
 * Everything else, above all publishing, is for supervisors. SharePoint content approval enforces the same.
 */
export function checkArticleAction(
  article: IRuleArticle, action: ArticleAction, actor: IActor, rejectionReason: string = ''
): RuleCheck {
  if (actor.role === 'requester') {
    return refuse('role');
  }
  if (FROM[action].indexOf(article.status) < 0) {
    return refuse('transition');
  }
  if (action === 'withdraw' && article.status !== 'Published' && !article.hasPublishedVersion) {
    return refuse('transition');
  }
  if (actor.role === 'agent') {
    const isOwn = sameEmail(article.author.email, actor.email);
    const mayEdit = action === 'edit' && (isOwn || article.status === 'Published');
    if (!mayEdit && !(action === 'submit' && isOwn)) {
      return refuse('role');
    }
  }
  return action === 'reject' && !rejectionReason.trim() ? refuse('rejectionReasonRequired') : { allowed: true };
}

export const SUMMARY_MAX_LENGTH = 500;

/** The summary of an article whose author wrote none: the start of the text. */
export function automaticSummary(html: string): string {
  return shorten(plainText(html), SUMMARY_MAX_LENGTH);
}

export const REVIEW_AFTER_DAYS = 90;
export const OUTDATED_AFTER_DAYS = 180;

export type ArticleAge = 'current' | 'reviewSoon' | 'outdated';

/** "May be outdated" for everybody from 180 days; supervisors see a hint from 90 days. */
export function articleAge(article: Pick<IRuleArticle, 'publishedAt'>, calendar: WorkingCalendar, now: Date): ArticleAge {
  const published = timeOf(article.publishedAt);
  if (isNaN(published)) {
    return 'current';
  }
  const days = calendar.dayNumber(now.getTime()) - calendar.dayNumber(published);
  if (days >= OUTDATED_AFTER_DAYS) {
    return 'outdated';
  }
  return days >= REVIEW_AFTER_DAYS ? 'reviewSoon' : 'current';
}
