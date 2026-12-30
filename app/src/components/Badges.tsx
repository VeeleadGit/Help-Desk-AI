import * as React from 'react';
import type { ArticleStatus, TicketPriority, TicketStatus } from '../domain';
import { format, sharedStrings } from '../loc';
import type { ISlaInfo } from '../services/contracts';
import styles from './components.module.scss';
import { articleStatusText, formatDuration, priorityText, slaDetails, statusText } from './format';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
const toneClass: Record<Tone, string> = {
  neutral: styles.toneNeutral,
  info: styles.toneInfo,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger
};

/** Label with text. The colour only supports the text and never carries the meaning alone. */
export const Badge: React.FC<{ tone?: Tone; title?: string; className?: string; hasDot?: boolean; children?: React.ReactNode }> = ({ tone = 'neutral', title, className = '', hasDot, children }) => (
  <span className={`${styles.badge} ${toneClass[tone]} ${hasDot ? styles.badgeDot : ''} ${className}`.trim()} title={title}>{children}</span>
);

const statusTone: Record<TicketStatus, Tone> = {
  New: 'neutral', Assigned: 'info', InProgress: 'info', Pending: 'warning', Escalated: 'danger', Resolved: 'success',
  Closed: 'neutral', Merged: 'neutral', Spam: 'neutral'
};
const priorityLook: Record<TicketPriority, { className: string; bars: number }> = {
  Critical: { className: styles.priorityCritical, bars: 3 }, High: { className: styles.priorityHigh, bars: 3 },
  Medium: { className: styles.priorityMedium, bars: 2 }, Low: { className: styles.priorityLow, bars: 1 }
};
const articleTone: Record<ArticleStatus, Tone> = { Draft: 'neutral', 'In Review': 'warning', Published: 'success', Withdrawn: 'neutral' };

export const StatusBadge: React.FC<{ status: TicketStatus }> = ({ status }) => <Badge tone={statusTone[status]}>{statusText(status)}</Badge>;
/** Signal bars and the word. */
export const PriorityBadge: React.FC<{ priority: TicketPriority }> = ({ priority }) => (
  <span className={`${styles.priority} ${priorityLook[priority].className}`}>
    <svg width="13" height="12" viewBox="0 0 13 12" aria-hidden="true">
      {[1, 2, 3].map(bar => <rect key={bar} x={(bar - 1) * 5} y={12 - bar * 4} width="3" height={bar * 4} rx="1" className={bar > priorityLook[priority].bars ? styles.priorityOff : undefined} />)}
    </svg>
    <span>{priorityText(priority)}</span>
  </span>
);
export const ArticleStatusBadge: React.FC<{ status: ArticleStatus }> = ({ status }) => (
  <Badge tone={articleTone[status]}>{articleStatusText(status)}</Badge>
);

/** Due state in words, with the working time left: "45 min left", "3 h 20 min overdue". The colour only supports the words. */
export const SlaBadge: React.FC<{ sla: ISlaInfo | undefined; withFirstReply?: boolean }> = ({ sla, withFirstReply }) => sla ? (
  <>
    <TimeLeft state={sla.state} remainingMinutes={sla.remainingMinutes} />
    {withFirstReply && sla.firstReply && <span className={styles.caption}>{format(sharedStrings.firstReplyIn, slaDetails(sla.firstReply.state, sla.firstReply.remainingMinutes))}</span>}
  </>
) : null;

export const TimeLeft: React.FC<Pick<ISlaInfo, 'state' | 'remainingMinutes'>> = ({ state, remainingMinutes }) => {
  const text = slaDetails(state, remainingMinutes);
  return state === 'Breached' || state === 'AtRisk'
    ? <Badge tone={state === 'Breached' ? 'danger' : 'warning'} title={sharedStrings.slaHint}>{text}</Badge>
    : <span className={styles.dueText} title={sharedStrings.slaHint}>{text}</span>;
};

/** For lists: the used time against the target, "31 h of 18 h". The colour and the tooltip tell more, and a screen reader hears it. */
export const TatShort: React.FC<{ sla: ISlaInfo | undefined }> = ({ sla }) => {
  const tat = sla?.tat;
  if (!sla || !tat) {
    return <>-</>;
  }
  const { elapsedMinutes, targetMinutes, isMet } = tat;
  const state = isMet === undefined ? slaDetails(sla.state, sla.remainingMinutes) : isMet ? sharedStrings.tatMet : sharedStrings.tatMissed;
  const tone = isMet === false || sla.state === 'Breached' ? styles.tatLate : isMet === undefined && sla.state === 'AtRisk' ? styles.tatSoon : '';
  return (
    <span className={`${styles.tatShort} ${tone}`}
      title={targetMinutes === undefined ? state : format(sharedStrings.tatDetails, state, formatDuration(elapsedMinutes), formatDuration(targetMinutes))}>
      {targetMinutes === undefined ? formatDuration(elapsedMinutes) : format(sharedStrings.tatOf, formatDuration(elapsedMinutes), formatDuration(targetMinutes))}
      <span className={styles.visuallyHidden}>, {state}</span>
    </span>
  );
};

/** Turnaround time of a ticket: what is left or how it ended, and the used time against the target. */
export const Tat: React.FC<{ sla: ISlaInfo | undefined; withFirstReply?: boolean }> = ({ sla, withFirstReply }) => {
  const tat = sla?.tat;
  if (!sla || !tat) {
    return <>-</>;
  }
  const { elapsedMinutes, targetMinutes, isMet } = tat;
  return (
    <span className={styles.tat} title={sharedStrings.tatHint}>
      {isMet === undefined ? sla.state !== 'None' && <TimeLeft state={sla.state} remainingMinutes={sla.remainingMinutes} />
        : <Badge tone={isMet ? 'success' : 'danger'}>{isMet ? sharedStrings.tatMet : sharedStrings.tatMissed}</Badge>}
      <span className={styles.caption}>
        {targetMinutes === undefined ? formatDuration(elapsedMinutes) : format(sharedStrings.tatOf, formatDuration(elapsedMinutes), formatDuration(targetMinutes))}
      </span>
      {withFirstReply && sla.firstReply && <span className={styles.caption}>{format(sharedStrings.firstReplyIn, slaDetails(sla.firstReply.state, sla.firstReply.remainingMinutes))}</span>}
    </span>
  );
};
