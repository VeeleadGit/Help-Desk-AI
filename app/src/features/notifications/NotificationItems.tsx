import * as React from 'react';
import { Badge, formatAgo, formatDateTime, roleText, Tile, type TileTone, useMessages } from '../../components';
import { type INotification, type NotificationEvent, toAppError } from '../../domain';
import { format, notificationStrings } from '../../loc';
import { requesterCanCause } from '../../rules';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import styles from './Notifications.module.scss';
import { announceRead, eventText } from './useNotifications';

/** The picture and the colour of an event. */
export const LOOKS: Partial<Record<NotificationEvent, [string, TileTone]>> = {
  UnAssigned: ['AddFriend', 'warning'], Assigned: ['AddFriend', 'marker'], Reply: ['Message', 'info'], Attachment: ['Attach', 'info'], 'Internal Note': ['EditNote', 'warning'],
  'In Progress': ['Sync', 'info'], 'Pending Info': ['Clock', 'warning'], Resolved: ['Accept', 'success'], Closed: ['Completed', 'success'], Merged: ['Merge', 'marker'],
  'Draft Created': ['Document', 'marker'], 'Submitted for Approval': ['Send', 'info'], Resubmitted: ['Sync', 'info'], 'Approved / Published': ['Accept', 'success'],
  'Rejected / Returned': ['EditNote', 'warning'], Withdrawn: ['Cancel', 'warning'],
  Reopened: ['Refresh', 'warning'], Escalated: ['Warning', 'danger'], 'SLA Warning': ['Clock', 'warning'], 'SLA Breached': ['Clock', 'danger'], 'AI answer reported': ['Robot', 'danger']
};

/** Everybody can add a row to the list in SharePoint. This one did not come from a step of the app (security test, D3). */
function isMadeByHand(item: INotification): boolean {
  return item.isFromStaff === false && !requesterCanCause(item.event);
}

/** Messages with a link to their ticket or article. Opening one marks it as read. */
export const NotificationItems: React.FC<{ items: readonly INotification[]; onChanged: () => void; onOpen?: () => void }> = ({ items, onChanged, onOpen }) => {
  const { services, role } = useApp();
  const messages = useMessages();
  const markRead = (item: INotification): void => {
    if (!item.isRead) {
      services.notifications.markRead(role, [item]).then(() => {
        announceRead();
        onChanged();
      }, error => messages.showError(toAppError(error)));
    }
  };
  return (
    <ul className={styles.list}>
      {items.map(item => {
        const [icon, tone] = LOOKS[item.event] ?? ['Ringer', 'marker'];
        const title = <>{eventText(item.event)}{!item.isRead && <span className={styles.visuallyHidden}>, {notificationStrings.unread}</span>}</>;
        return (
          <li key={item.id} className={item.isRead ? undefined : styles.unread}>
            <Tile icon={icon} tone={tone} />
            <div className={styles.text}>
              {/* The link covers the whole entry. */}
              {item.ticketId ? (
                <RouteLink to={`/tickets/${item.ticketId}`} className={styles.event} title={format(notificationStrings.openTicket, `HD-${item.ticketId}`)} onClick={() => {
                  markRead(item);
                  onOpen?.();
                }}>{title}</RouteLink>
              ) : <span className={styles.event}>{title}</span>}
              <span className={styles.message}>{item.message}</span>
              {isMadeByHand(item) && (
                <span className={styles.warning}><Badge tone="danger">{notificationStrings.notFromHelpdesk}</Badge> {notificationStrings.notFromHelpdeskText}</span>
              )}
              <span className={styles.meta}>
                <span title={formatDateTime(item.createdAt)}>{formatAgo(item.createdAt)}</span>
                {item.byName && ` · ${format(item.isFromStaff === false ? notificationStrings.writtenByOther : notificationStrings.writtenBy, item.byName)}`}
                {item.toRole && ` · ${format(notificationStrings.toRole, roleText(item.toRole))}`}
              </span>
            </div>
            {!item.isRead && (
              <button type="button" className={styles.read} title={notificationStrings.markRead} aria-label={`${notificationStrings.markRead}: ${eventText(item.event)}`} onClick={() => markRead(item)}><i aria-hidden="true" /></button>
            )}
          </li>
        );
      })}
    </ul>
  );
};
