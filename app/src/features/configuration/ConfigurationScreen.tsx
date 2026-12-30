import { Pivot, PivotItem } from '@fluentui/react';
import * as React from 'react';
import { InlineMessage, Page, SideLayout, Surface, useAsync } from '../../components';
import type { SettingKey } from '../../domain';
import { configurationStrings as strings, format, shellStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import { AgentsTab } from './AgentsTab';
import { AssignmentTab } from './AssignmentTab';
import { BrandingTab } from './BrandingTab';
import { CategoriesTab } from './CategoriesTab';
import styles from './Configuration.module.scss';
import { MergeTab } from './MergeTab';
import { NotificationsTab } from './NotificationsTab';
import { TimeTab } from './TimeTab';

/** Settings that a page here can repair. The others belong to "AI and Azure" and to Setup, which name them too. */
const OWN_SETTINGS: readonly SettingKey[] = [
  'sla_config', 'sla_targets', 'reopening', 'escalation', 'pending_user', 'notification_rules', 'auto_assignment', 'merge_settings', 'branding'
];

export interface ITabProps {
  /** The list of damaged settings is then read again. */
  onSaved: () => void;
}

/** The look and the messages belong to the view for admins. A supervisor who does not own the site finds them with the rules. */
const LOOK: readonly string[] = ['branding', 'notifications'];

const tabs: { key: string; icon: string; title: () => string; Content: React.ComponentType<ITabProps> }[] = [
  { key: 'categories', icon: 'Tag', title: () => strings.tabCategories, Content: CategoriesTab },
  { key: 'agents', icon: 'People', title: () => strings.tabAgents, Content: AgentsTab },
  { key: 'assignment', icon: 'Switch', title: () => strings.tabAssignment, Content: AssignmentTab },
  { key: 'time', icon: 'Clock', title: () => strings.tabTime, Content: TimeTab },
  { key: 'merge', icon: 'Merge', title: () => strings.tabMerge, Content: MergeTab },
  { key: 'branding', icon: 'Color', title: () => strings.tabBranding, Content: BrandingTab },
  { key: 'notifications', icon: 'Ringer', title: () => strings.tabNotifications, Content: NotificationsTab }
];

/** Settings for supervisors. The open part is in the address, so other screens can link to it. */
const ConfigurationScreen: React.FC = () => {
  const { services: { configuration }, user } = useApp();
  const router = useRouter();
  const { path, query } = router.location;
  const isLook = user.isSiteOwner && LOOK.indexOf(query.tab) >= 0;
  const shown = tabs.filter(({ key }) => !user.isSiteOwner || (LOOK.indexOf(key) >= 0) === isLook);
  const tab = shown.find(item => item.key === query.tab) ?? shown[0];
  const invalid = useAsync(() => configuration.getInvalidKeys(), [configuration, tab]);
  const names = (invalid.data ?? []).filter(key => OWN_SETTINGS.indexOf(key) >= 0).map(key => strings[`setting_${key}` as const]);
  return (
    <Page icon={isLook ? 'Color' : undefined} title={isLook ? strings.lookTitle : strings.title} subtitle={isLook ? strings.lookSubtitle : strings.subtitle}
      commands={!isLook && <RouteLink to="/audit" query={{ source: 'configuration' }}>{shellStrings.menuHistory}</RouteLink>}>
      {names.length > 0 && <InlineMessage kind="warning">{format(strings.invalidTitle, names.join(', '))}</InlineMessage>}
      <SideLayout nav={
          <Pivot aria-label={strings.tabs} headersOnly selectedKey={tab.key} getTabId={key => `hd-config-${key}`}
            onLinkClick={item => router.navigate(path, { query: { tab: item?.props.itemKey } })}>
            {shown.map(item => <PivotItem key={item.key} itemKey={item.key} headerText={item.title()} itemIcon={item.icon} />)}
          </Pivot>
      }>
        <Surface>
          <div role="tabpanel" aria-labelledby={`hd-config-${tab.key}`} className={styles.tabPanel}>
            <tab.Content key={tab.key} onSaved={invalid.reload} />
          </div>
        </Surface>
      </SideLayout>
    </Page>
  );
};
export default ConfigurationScreen;
