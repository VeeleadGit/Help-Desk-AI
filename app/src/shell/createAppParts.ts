import type { IDataContext } from '../data/contracts';
import type { IProvisioner } from '../provisioning/contracts';
import { createServices } from '../services';
import type { IAppParts } from './context';
import type { IHostContext } from './hostContext';

export interface IAppSources {
  host: IHostContext;
  data: IDataContext;
  provisioner: IProvisioner;
  /** Clock for tests and the demo. */
  now?: () => Date;
}

/** The one place where storage and services are put together: for the product, the demo and tests. */
export function createAppParts({ host, data, provisioner, now }: IAppSources): IAppParts {
  const services = createServices(data, { now, sendMail: host.sendMail, appVersion: host.appVersion });
  return { host, services, provisioner };
}
