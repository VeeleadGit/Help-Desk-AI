import * as React from 'react';
import { Badge, formatDateTime, slaText, Tat, type Tone } from '../../components';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { firstReplyMet } from '../../rules';
import type { ITicketDetail } from '../../services/contracts';
import { People } from './Facts';
import styles from './TicketDetail.module.scss';

interface IStep {
  key: string;
  title: string;
  at: string | undefined;
  text?: React.ReactNode;
}

/** Ownership and SLA: the state, the reason of a delay, and what happened when. Staff only. */
export const SlaTrail: React.FC<{ detail: ITicketDetail; onShowAll: () => void }> = ({ detail, onShowAll }) => {
  const { ticket, sla } = detail;
  const { tat } = sla;
  const [tone, label]: [Tone, string] = tat?.isMet !== undefined ? (tat.isMet ? ['success', sharedStrings.tatMet] : ['danger', sharedStrings.tatMissed])
    : [sla.state === 'Breached' ? 'danger' : sla.state === 'AtRisk' ? 'warning' : sla.state === 'OnTrack' ? 'success' : 'neutral', slaText(sla.state)];
  const isInTime = firstReplyMet(ticket);
  const steps: IStep[] = [
    { key: 'created', title: strings.factCreated, at: ticket.createdAt, text: ticket.requester.name },
    { key: 'assigned', title: strings.factAssigned, at: ticket.assignedAt, text: ticket.assignedAgent?.name },
    { key: 'replied', title: strings.factFirstReply, at: ticket.firstReplyAt, text: isInTime === undefined ? undefined : isInTime ? strings.inTime : strings.tooLate },
    { key: 'waiting', title: strings.trailWaiting, at: ticket.status === 'Pending' ? ticket.pendingSince : undefined, text: ticket.requester.name },
    { key: 'resolved', title: strings.factResolved, at: ticket.resolvedAt },
    { key: 'closed', title: strings.factClosed, at: ticket.closedAt }
  ].filter(step => !!step.at).sort((a, b) => Date.parse(a.at ?? '') - Date.parse(b.at ?? ''));
  return (
    <section className={styles.trail} aria-labelledby="hd-trail-title">
      <div className={styles.recentHeader}>
        <h2 id="hd-trail-title" className={styles.factsTitle}>{strings.trailTitle}</h2>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <People detail={detail} isStaff />
      {tat && (
        <dl className={styles.trailFigures}>
          <div className={styles.fact}><dt>{strings.factTat}</dt><dd><Tat sla={sla} /></dd></div>
          {ticket.dueAt && <div className={styles.fact}><dt>{strings.factDue}</dt><dd>{formatDateTime(ticket.dueAt)}</dd></div>}
        </dl>
      )}
      {tat?.delay && <p className={styles.trailReason}><strong>{strings.trailReason}</strong> {strings[`delay_${tat.delay}` as const]}</p>}
      <ol className={styles.trailSteps}>
        {steps.map(step => (
          <li key={step.key}><strong>{step.title}</strong><span className={styles.meta}>{formatDateTime(step.at)}{step.text ? ` · ${String(step.text)}` : ''}</span></li>
        ))}
        {!ticket.firstReplyAt && ticket.firstReplyDueAt && !ticket.resolvedAt && (
          <li className={styles.trailNext}><strong>{strings.factFirstReply}</strong><span className={styles.meta}>{format(strings.trailTarget, formatDateTime(ticket.firstReplyDueAt))}</span></li>
        )}
      </ol>
      <button type="button" className={styles.textButton} onClick={onShowAll}>{strings.trailHistory}</button>
    </section>
  );
};
