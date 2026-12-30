import * as React from 'react';
import type { NotificationEvent } from '../../domain';
import { notificationStrings } from '../../loc';
import { useApp } from '../../shell/context';

const POLL_MS = 60000;
const CHANGED = 'helpdesk:notifications-read';
/** Bell and list are separate parts of the page: one tells the other that something was read. */
const signals = new EventTarget();

export function announceRead(): void {
  signals.dispatchEvent(new Event(CHANGED));
}

/** Number of unread messages for the active role, read again every minute while the tab is visible. */
export function useUnreadCount(): number {
  const { services, role } = useApp();
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    let isCurrent = true;
    const read = (): void => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      // The bell is a comfort: it keeps the last number when SharePoint does not answer.
      services.notifications.countUnread(role).then(value => isCurrent && setCount(value), () => undefined);
    };
    setCount(0);
    read();
    const timer = setInterval(read, POLL_MS);
    signals.addEventListener(CHANGED, read);
    document.addEventListener('visibilitychange', read);
    return () => {
      isCurrent = false;
      clearInterval(timer);
      signals.removeEventListener(CHANGED, read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [services, role]);
  return count;
}

const ARTICLE_EVENTS: readonly NotificationEvent[] = [
  'Draft Created', 'Submitted for Approval', 'Resubmitted', 'Approved / Published', 'Rejected / Returned', 'Withdrawn'
];
export function isArticleEvent(event: NotificationEvent): boolean {
  return ARTICLE_EVENTS.indexOf(event) >= 0;
}

export function eventText(event: NotificationEvent): string {
  return (notificationStrings as Record<string, string>)[`event${event.replace(/[^A-Za-z]/g, '')}`] ?? event;
}
