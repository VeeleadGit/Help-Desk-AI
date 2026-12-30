import { ThemeProvider } from '@fluentui/react';
import { render, type RenderResult } from '@testing-library/react';
import * as React from 'react';
import { ConfirmProvider, MessagesProvider } from '../components';
import type { Role } from '../domain';
import { AppProvider } from '../shell/HelpdeskApp';
import { ParamsProvider, RouterProvider } from '../shell/router';
import { buildHash, HOME_PATH } from '../shell/routing';
import { createWorld, type ITestSession, type ITestWorld } from './harness';
import type { people } from './seed';

export interface IRenderOptions {
  role: Role;
  /** Default: rita, ana or sue, who fit the role. */
  person?: keyof typeof people;
  world?: ITestWorld;
  /** Address below the role, for example `/tickets/12`. */
  path?: string;
  query?: Record<string, string>;
  /** Route parameters, for example `{ id: '12' }`. */
  params?: Record<string, string>;
  /** Answer to "Leave without saving?". Default: yes. */
  confirmLeave?: () => Promise<boolean>;
}

const defaults: Record<Role, keyof typeof people> = { requester: 'rita', agent: 'ana', supervisor: 'sue' };

/** Shows one screen with real services on in-memory data. */
export async function renderScreen(
  screen: React.ReactElement, options: IRenderOptions
): Promise<RenderResult & { world: ITestWorld; session: ITestSession }> {
  const world = options.world ?? createWorld();
  const session = world.as(options.person ?? defaults[options.role], options.role);
  window.location.hash = buildHash(options.role, options.path ?? HOME_PATH[options.role], options.query);
  const { users, configuration } = session.services;
  const [user, site, branding] = [await users.getCurrentUser(), await users.getSiteInfo(), await configuration.get('branding')];
  const result = render(
    <ThemeProvider>
      <ConfirmProvider>
        <MessagesProvider>
          <RouterProvider roles={user.roles} initialRole={options.role} confirmLeave={options.confirmLeave ?? (() => Promise.resolve(true))}>
            <AppProvider parts={session.parts} user={user} site={site} initialBranding={branding}>
              <ParamsProvider params={options.params ?? {}}>{screen}</ParamsProvider>
            </AppProvider>
          </RouterProvider>
        </MessagesProvider>
      </ConfirmProvider>
    </ThemeProvider>
  );
  return Object.assign(result, { world, session });
}
