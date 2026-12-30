import type { WorkingCalendar } from './calendar';
import { fieldAudit } from './audit';
import { isFinished } from './sla';
import { planStatusChange, refuse } from './status';
import { samePerson } from './text';
import type { IActor, IRuleTicket, ITicketChange, PlanResult, RuleCheck } from './types';

export interface IFeedback {
  /** 1 (very unhappy) to 5 (very happy). Optional, like the comment. */
  score?: number;
  comment?: string;
}

export function isValidScore(score: number | undefined): boolean {
  return score === undefined || (score >= 1 && score <= 5 && Math.floor(score) === score);
}

/** Feedback comes from the requester, from the moment the ticket is resolved. It can be given or changed later. */
export function checkFeedback(ticket: IRuleTicket, actor: IActor, feedback: IFeedback): RuleCheck {
  if (!samePerson(ticket.requester, actor)) {
    return refuse('notOwnTicket');
  }
  if (!isFinished(ticket)) {
    return refuse('notResolved');
  }
  return isValidScore(feedback.score) ? { allowed: true } : refuse('scoreInvalid');
}

/** Empty parts are not written, so "no score" never becomes 0. */
function feedbackFields(feedback: IFeedback): ITicketChange {
  const change: ITicketChange = {};
  const comment = (feedback.comment || '').trim();
  if (feedback.score !== undefined) {
    change.satisfactionScore = feedback.score;
  }
  if (comment) {
    change.satisfactionComment = comment;
  }
  return change;
}

function feedbackText({ satisfactionScore, satisfactionComment }: ITicketChange): string {
  const score = satisfactionScore === undefined ? '' : ` Score: ${satisfactionScore} of 5.`;
  return score + (satisfactionComment ? ` Feedback: ${satisfactionComment}` : '');
}

/** The requester confirms the solution: the ticket is closed and the feedback is stored with it. */
export function planCloseWithFeedback(
  ticket: IRuleTicket, actor: IActor, feedback: IFeedback, calendar: WorkingCalendar, now: Date
): PlanResult {
  const check = checkFeedback(ticket, actor, feedback);
  if (!check.allowed) {
    return check;
  }
  const plan = planStatusChange(ticket, 'Closed', { ...actor, role: 'requester' }, calendar, now);
  if (!plan.allowed) {
    return plan;
  }
  const fields = feedbackFields(feedback);
  plan.audit[0].details += ` Closed by the requester.${feedbackText(fields)}`;
  return { ...plan, change: { ...plan.change, ...fields } };
}

/** Feedback without a change of status, for a ticket that is already resolved or closed. */
export function planFeedback(ticket: IRuleTicket, actor: IActor, feedback: IFeedback): PlanResult {
  const check = checkFeedback(ticket, actor, feedback);
  if (!check.allowed) {
    return check;
  }
  const change = feedbackFields(feedback);
  if (change.satisfactionScore === undefined && !change.satisfactionComment) {
    return refuse('nothingChanged');
  }
  const before = ticket.satisfactionScore === undefined ? '' : String(ticket.satisfactionScore);
  const after = change.satisfactionScore === undefined ? before : String(change.satisfactionScore);
  const audit = fieldAudit(ticket, 'Feedback', before, after);
  audit.details = feedbackText(change).trim();
  return { allowed: true, change, audit: [audit] };
}

export interface ISatisfactionSummary {
  answers: number;
  /** Average with one decimal; undefined without answers. */
  average?: number;
  /** Number of answers for the scores 1 to 5, in that order. */
  distribution: number[];
}

export function satisfactionSummary(tickets: Pick<IRuleTicket, 'satisfactionScore'>[]): ISatisfactionSummary {
  const distribution = [0, 0, 0, 0, 0];
  tickets.forEach(({ satisfactionScore }) => {
    if (satisfactionScore !== undefined && isValidScore(satisfactionScore)) {
      distribution[satisfactionScore - 1]++;
    }
  });
  const answers = distribution.reduce((sum, count) => sum + count, 0);
  const points = distribution.reduce((sum, count, index) => sum + count * (index + 1), 0);
  return { answers, distribution, average: answers > 0 ? Math.round((points / answers) * 10) / 10 : undefined };
}
