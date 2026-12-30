import * as React from 'react';
import type { IAiModule } from '../ai';
import type { ISiteInfo } from '../data/contracts';
import type { IBranding, ICurrentUser, Role } from '../domain';
import type { IProvisioner } from '../provisioning/contracts';
import type { IServices } from '../services/contracts';
import type { IHostContext } from './hostContext';

/** Everything created once at start-up. */
export interface IAppParts {
  host: IHostContext;
  services: IServices;
  ai: IAiModule;
  provisioner: IProvisioner;
}

export interface IAppContext extends IAppParts {
  user: ICurrentUser;
  site: ISiteInfo;
  /** The role the user works in now; always one of `user.roles`. */
  role: Role;
  /** Opens the start screen of another role. */
  switchRole: (role: Role) => void;
  branding: IBranding;
  /** Call after saving branding. */
  refreshBranding: () => Promise<void>;
}

export const AppContext = React.createContext<IAppContext | undefined>(undefined);

export function useApp(): IAppContext {
  const context = React.useContext(AppContext);
  if (!context) {
    throw new Error('useApp needs the helpdesk shell around it.');
  }
  return context;
}

export function useServices(): IServices {
  return useApp().services;
}

export function useAi(): IAiModule {
  return useApp().ai;
}
