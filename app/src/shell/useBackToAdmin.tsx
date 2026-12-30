import * as React from 'react';
import { supervisorStrings } from '../loc';
import { VIEW_HOME, ViewContext } from './menu';
import { RouteLink } from './router';

/** Way back from a page of the team that was opened out of the admin view, whose menu has no entry for it. Nothing in other views. */
export function useBackToAdmin(): React.ReactNode {
  return React.useContext(ViewContext) === 'admin' ? <RouteLink to={VIEW_HOME.admin}>{supervisorStrings.backToToday}</RouteLink> : undefined;
}
