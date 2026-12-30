import { Callout, DirectionalHint } from '@fluentui/react';
import * as React from 'react';
import { AsyncView, EmptyState, IconButton, useAction, useAsync } from '../../components';
import { format, notificationStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import styles from './Notifications.module.scss';
import { NotificationItems } from './NotificationItems';
import { announceRead, useUnreadCount } from './useNotifications';

const SHOWN = 10;
const CALLOUT = { root: { borderRadius: 14 }, calloutMain: { borderRadius: 14 } };

/** Bell in the header with the latest messages. */
export const NotificationBell: React.FC = () => {
  const count = useUnreadCount();
  const [isOpen, setIsOpen] = React.useState(false);
  const title = React.useRef<HTMLHeadingElement>(null);
  const isFocused = React.useRef(false);
  // The list is still loading, so the only link is the last one. The title is always there and in view.
  const focusTitle = (): void => {
    if (!isFocused.current) {
      isFocused.current = true;
      title.current?.focus();
    }
  };
  React.useEffect(() => {
    isFocused.current = false;
  }, [isOpen]);
  const label = count > 0 ? format(notificationStrings.bell, count > 99 ? '99+' : count) : notificationStrings.bellNone;
  return (
    <div className={styles.bell}>
      <IconButton id="hd-bell" iconProps={{ iconName: 'Ringer' }} title={label} ariaLabel={label} aria-haspopup="dialog" aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)} />
      {count > 0 && <span className={styles.count} aria-hidden="true">{count > 99 ? '99+' : count}</span>}
      {isOpen && (
        <Callout target="#hd-bell" role="dialog" ariaLabel={notificationStrings.title} directionalHint={DirectionalHint.bottomRightEdge}
          onPositioned={focusTitle} onDismiss={() => setIsOpen(false)} calloutMaxHeight={560} calloutWidth={384} isBeakVisible={false} gapSpace={8} styles={CALLOUT}>
          <Latest titleRef={title} total={count} onClose={() => setIsOpen(false)} />
        </Callout>
      )}
    </div>
  );
};

const Latest: React.FC<{
  titleRef: React.Ref<HTMLHeadingElement>;
  /** All unread messages, also those that are not in this short list. */
  total: number;
  onClose: () => void;
}> = ({ titleRef, total, onClose }) => {
  const { services, role } = useApp();
  const list = useAsync(async () => (await services.notifications.list(role, { pageSize: SHOWN })).items, [services, role]);
  const { run, isBusy } = useAction();
  const unread = Math.max(total, (list.data ?? []).filter(item => !item.isRead).length);
  return (
    <div className={styles.latest}>
      <header className={styles.head}>
        <h2 ref={titleRef} tabIndex={-1}>{notificationStrings.title}</h2>
        {unread > 0 && <span className={styles.pill}>{format(notificationStrings.unreadCount, unread)}</span>}
        {unread > 0 && (
          <button type="button" className={styles.textButton} disabled={isBusy} onClick={() => {
            run(async () => {
              await services.notifications.markAllRead(role);
              announceRead();
              list.reload();
            }).catch(() => undefined);
          }}>{notificationStrings.markAllRead}</button>
        )}
      </header>
      <div className={styles.scroll}>
        <AsyncView state={list} isEmpty={items => items.length === 0}
          empty={<EmptyState icon="Ringer" title={notificationStrings.empty} text={notificationStrings.emptyHint} />}>
          {items => <NotificationItems items={items} onChanged={list.reload} onOpen={onClose} />}
        </AsyncView>
      </div>
      <RouteLink to="/notifications" className={styles.all} onClick={onClose}>{notificationStrings.showAll}</RouteLink>
    </div>
  );
};
