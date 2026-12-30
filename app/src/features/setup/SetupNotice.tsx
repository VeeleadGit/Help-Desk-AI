import * as React from 'react';
import { InlineMessage, useAsync } from '../../components';
import { setupStrings as strings } from '../../loc';
import { useApp } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';

/**
 * Tells a site owner, on every screen of the supervisor, that a new version of the app needs new parts in the lists.
 * Everybody else sees nothing: they could not do anything about it.
 */
export const SetupNotice: React.FC = () => {
  const { user, role } = useApp();
  return user.isSiteOwner && role === 'supervisor' ? <UpdateNotice /> : null;
};

const UpdateNotice: React.FC = () => {
  const { provisioner } = useApp();
  const { location } = useRouter();
  const isOnHealth = location.path === '/setup';
  // Read again when the health screen is left, where the repair is done. A failure here must not disturb the work; the health screen shows it.
  const state = useAsync(() => (isOnHealth ? Promise.resolve('ready' as const) : provisioner.getState().catch(() => 'ready' as const)), [provisioner, isOnHealth]);
  return state.data === 'update_available' && !isOnHealth ? (
    <InlineMessage kind="warning">{strings.updateTitle}. <RouteLink to="/setup">{strings.updateLink}</RouteLink></InlineMessage>
  ) : null;
};
