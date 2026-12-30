import { initializeIcons } from '@fluentui/react';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { EmptyState } from '../../components/States';
import { toAppError } from '../../domain';
import { shellStrings } from '../../loc';
import { connectToSharePoint, type IConnectOptions } from '../../shell/connectToSharePoint';
import type { IAppParts } from '../../shell/context';
import { HelpdeskApp } from '../../shell/HelpdeskApp';

export interface IStartedApp {
  /** Opens the data site. A failure is shown in the app, not thrown. */
  connect: (options: IConnectOptions) => Promise<void>;
  render: (theme: IReadonlyTheme | undefined, canFillWindow: boolean) => void;
  unmount: () => void;
}

/** The app in one element of the page. A chunk of its own, so that the page does not wait for it. */
export function startApp(element: HTMLElement): IStartedApp {
  // SharePoint usually has the icons already; the call then changes nothing.
  initializeIcons(undefined, { disableWarnings: true });
  const root = createRoot(element);
  let parts: IAppParts | undefined;
  let failure = '';
  return {
    connect: async options => {
      try {
        parts = await connectToSharePoint(options);
      } catch (error) {
        parts = undefined;
        failure = toAppError(error).message;
      }
    },
    render: (theme, canFillWindow) => root.render(parts
      ? React.createElement(HelpdeskApp, { parts, theme, canFillWindow })
      : React.createElement(EmptyState, { icon: 'Error', title: shellStrings.startFailedTitle, text: failure })),
    unmount: () => root.unmount()
  };
}
