import * as React from 'react';
import { Loading } from '../../components';
import type { IProvisioner } from '../../provisioning/contracts';
import type { IServices, SetupState } from '../../services/contracts';

export { SetupNotice } from './SetupNotice';

export interface ISetupHostProps {
  provisioner: IProvisioner;
  services: IServices;
  state: SetupState;
  /** Starts the app again after a successful setup. */
  onDone: () => void;
}

// Needed once in the life of a site, so nobody else downloads it.
const FirstRun = React.lazy(() => import(/* webpackChunkName: 'hd-first-run' */ './FirstRun'));

/** First-run setup, shown to a site owner before the lists exist: no shell, no router around it. Owner: spfx. */
export const SetupHost: React.FC<ISetupHostProps> = props => (
  <React.Suspense fallback={<Loading />}>
    <FirstRun {...props} />
  </React.Suspense>
);
