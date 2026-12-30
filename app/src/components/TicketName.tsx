import { Icon } from '@fluentui/react';
import * as React from 'react';
import type { ITicket } from '../domain';
import { sharedStrings } from '../loc';
import { RouteLink } from '../shell/router';
import styles from './components.module.scss';

/** The name of a ticket in every list: number and marks, title, and a line about it. */
export const TicketName: React.FC<{ ticket: Pick<ITicket, 'id' | 'number' | 'title'>; meta?: string; isPinned?: boolean; children?: React.ReactNode }> = ({ ticket, meta, isPinned, children }) => (
  <div className={styles.ticketName}>
    <span className={styles.ticketId}>
      <span className={styles.ticketNumber}>{ticket.number}</span>
      {isPinned && <><Icon iconName="Pinned" aria-hidden /><span className={styles.visuallyHidden}>{sharedStrings.pinned}</span></>}
      {children}
    </span>
    <span className={styles.ticketTitle}><RouteLink to={`/tickets/${ticket.id}`}>{ticket.title}</RouteLink></span>
    {meta && <span className={styles.caption}>{meta}</span>}
  </div>
);
