import * as React from 'react';
import {
  Badge, channelText, DefaultButton, formatDate, formatDateTime, formatNumber, Initials, PriorityBadge, SlaBadge, Tat, TimeLeft, typeText
} from '../../components';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { firstReplyMet } from '../../rules';
import type { ITicketDetail } from '../../services/contracts';
import styles from './TicketDetail.module.scss';

/** Everything known about the ticket, as a list of names and values. In a narrow web part only what decides the next step, until asked for the rest. */
export const Facts: React.FC<{ detail: ITicketDetail; isStaff: boolean }> = ({ detail, isStaff }) => {
  const { ticket, sla } = detail;
  const [isOpen, setIsOpen] = React.useState(false);
  const showsDue = sla.state !== 'None';
  const isInTime = firstReplyMet(ticket);
  const line = (label: string, value: React.ReactNode, isShown: boolean, className: string): React.ReactNode => isShown && (
    <div className={className}><dt>{label}</dt><dd>{value || sharedStrings.notSet}</dd></div>
  );
  const main = (label: string, value: React.ReactNode, isShown: boolean = true): React.ReactNode => line(label, value, isShown, styles.fact);
  const row = (label: string, value: React.ReactNode, isShown: boolean = true): React.ReactNode =>
    line(label, value, isShown, `${styles.fact} ${isOpen ? '' : styles.foldedFact}`);
  return (
    <section className={styles.facts} aria-labelledby="hd-facts-title">
      <h2 id="hd-facts-title" className={styles.factsTitle}>{strings.factsTitle}</h2>
      {/* Staff see the people in the card above. */}
      {!isStaff && <People detail={detail} isStaff={false} />}
      <dl id="hd-facts" className={styles.factGrid}>
        {main(strings.factPriority, <PriorityBadge priority={ticket.priority} />)}
        {main(strings.factDue, formatDateTime(ticket.dueAt), !isStaff && showsDue && !!ticket.dueAt)}
        {main(strings.factTat, <Tat sla={sla} />, !isStaff && !!sla.tat)}
        {main(strings.factDueState, <><SlaBadge sla={sla} /> <span className={styles.meta}>{strings.dueCounted}</span></>, showsDue && !sla.tat)}
        {main(strings.factFirstReply, sla.firstReply ? <TimeLeft {...sla.firstReply} /> : <>{formatDateTime(ticket.firstReplyAt)} <Badge tone={isInTime ? 'success' : 'warning'}>{isInTime ? strings.inTime : strings.tooLate}</Badge></>,
          !isStaff && !!sla.firstReply)}
        {row(strings.factCategory, ticket.categoryName)}
        {row(strings.factSubCategory, ticket.subCategoryName)}
        {row(strings.factType, typeText(ticket.type))}
        {row(strings.factChannel, channelText(ticket.channel), isStaff)}
        {row(strings.factCreated, formatDateTime(ticket.createdAt), !isStaff)}
        {row(strings.factResolved, formatDateTime(ticket.resolvedAt), !isStaff && !!ticket.resolvedAt)}
        {row(strings.factClosed, formatDateTime(ticket.closedAt), !isStaff && !!ticket.closedAt)}
        {row(strings.factReopened, formatNumber(ticket.reopenCount), ticket.reopenCount > 0)}
        {row(strings.factScore, <Badge tone="info">{format(strings.scoreOf, ticket.satisfactionScore ?? 0)}</Badge>, !!ticket.satisfactionScore)}
        {row(strings.factUpdated, formatDate(ticket.modifiedAt))}
      </dl>
      <div className={styles.factsToggle}>
        <DefaultButton text={isOpen ? strings.factsLess : strings.factsMore} aria-expanded={isOpen} aria-controls="hd-facts" onClick={() => setIsOpen(!isOpen)} />
      </div>
    </section>
  );
};

/** Who asked and who works on it. */
export const People: React.FC<{ detail: ITicketDetail; isStaff: boolean }> = ({ detail: { ticket }, isStaff }) => (
  <div className={styles.people}>
    <Contact role={strings.factRequester} name={ticket.requester.name} text={isStaff ? ticket.requester.email : undefined} />
    <Contact role={strings.factAgent} name={ticket.assignedAgent?.name} />
  </div>
);

/** A person of the ticket with the part they have in it. */
const Contact: React.FC<{ role: string; name: string | undefined; text?: string }> = ({ role, name, text }) => (
  <div className={styles.contact}>
    {name ? <Initials name={name} /> : <i aria-hidden="true" />}
    <div>
      <span className={styles.meta}>{role}</span>
      <strong>{name ?? sharedStrings.unassigned}</strong>
      {text && <span className={styles.meta} title={text}>{text}</span>}
    </div>
  </div>
);
