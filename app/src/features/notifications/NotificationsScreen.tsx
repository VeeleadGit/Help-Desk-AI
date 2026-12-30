import * as React from 'react';
import { AsyncView, Chips, DefaultButton, EmptyState, FilterBar, Page, Surface, useAction, usePagedList } from '../../components';
import { notificationStrings, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import styles from './Notifications.module.scss';
import { NotificationItems } from './NotificationItems';
import { announceRead, useUnreadCount } from './useNotifications';

const NotificationsScreen: React.FC = () => {
  const { services, role } = useApp();
  const [onlyUnread, setOnlyUnread] = React.useState(false);
  const list = usePagedList(request => services.notifications.list(role, request), [services, role], 25);
  const { run, isBusy } = useAction();
  // Unread messages can also be on another page.
  const unread = useUnreadCount();
  const shown = list.items.filter(item => !onlyUnread || !item.isRead);

  return (
    <Page title={notificationStrings.title} commands={
      <DefaultButton iconProps={{ iconName: 'Accept' }} text={notificationStrings.markAllRead} disabled={isBusy || (unread === 0 && !list.items.some(item => !item.isRead))}
        onClick={() => run(async () => {
          await services.notifications.markAllRead(role);
          announceRead();
          list.reload();
        })} />
    }>
      <Surface>
        <Chips<'all' | 'unread'> label={notificationStrings.title} value={onlyUnread ? 'unread' : 'all'} onChange={key => setOnlyUnread(key === 'unread')} options={[
          { key: 'all', text: notificationStrings.allTab }, { key: 'unread', text: notificationStrings.unread, count: unread }
        ]} />
        <AsyncView state={list} isEmpty={() => shown.length === 0} empty={list.items.length > 0
          ? <EmptyState icon="Ringer" title={notificationStrings.noneUnread} text="" />
          : <EmptyState icon="Ringer" title={notificationStrings.empty} text={notificationStrings.emptyHint} />}>
          {() => <div className={styles.wide}><NotificationItems items={shown} onChanged={list.reload} /></div>}
        </AsyncView>
        {(list.page > 1 || list.hasNext) && (
          <div className={styles.pages}><FilterBar label={sharedStrings.nextPage}>
            <DefaultButton text={sharedStrings.previousPage} disabled={list.page === 1} onClick={list.previous} />
            <DefaultButton text={sharedStrings.nextPage} disabled={!list.hasNext} onClick={list.next} />
          </FilterBar></div>
        )}
      </Surface>
    </Page>
  );
};
export default NotificationsScreen;
