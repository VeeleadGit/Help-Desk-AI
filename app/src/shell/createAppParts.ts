import { createAiModule, type IAiDependencies } from '../ai';
import type { IDataContext } from '../data/contracts';
import type { IProvisioner } from '../provisioning/contracts';
import { createServices, type IServices } from '../services';
import type { IAppParts } from './context';
import type { IHostContext } from './hostContext';

export interface IAppSources {
  host: IHostContext;
  data: IDataContext;
  provisioner: IProvisioner;
  /** Clock for tests and the demo. */
  now?: () => Date;
  /** Release files of the AI backend for tests and the demo. Default: product.json. */
  aiRelease?: IAiDependencies['release'];
}

/** The one place where storage, services and AI are put together: for the product, the demo and tests. */
export function createAppParts({ host, data, provisioner, now, aiRelease }: IAppSources): IAppParts {
  const holder: { services?: IServices } = {};
  const ai = createAiModule({ host, data, now, release: aiRelease, getServices: () => holder.services as IServices });
  const services = createServices(data, { now, sendMail: host.sendMail, appVersion: host.appVersion });
  holder.services = services;
  return { host, services, ai, provisioner };
}
