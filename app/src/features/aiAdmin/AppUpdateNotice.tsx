import * as React from 'react';
import { InlineMessage, useAsync } from '../../components';
import { aiAdminStrings as strings, format } from '../../loc';
import { useAi, useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';

/** On the dashboard of a supervisor who is site owner: a newer version of this app exists. Nobody else could do anything about it. */
export const AppUpdateNotice: React.FC = () => {
  const { user, role } = useApp();
  const { location } = useRouter();
  return user.isSiteOwner && role === 'supervisor' && location.path === '/dashboard' ? <Notice /> : null;
};

const Notice: React.FC = () => {
  const { admin } = useAi();
  // The notice is an extra: without it, the dashboard works as always.
  const { data } = useAsync(() => admin.getAppUpdate().catch(() => undefined), [admin]);
  return data ? (
    <InlineMessage kind="info">{format(strings.updateAppAvailable, data.available, data.installed)} <RouteLink to="/ai">{strings.updateAppLink}</RouteLink></InlineMessage>
  ) : null;
};
