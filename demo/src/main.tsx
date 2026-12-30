import { initializeIcons } from '@fluentui/react';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { FakeRelease } from '../../app/src/ai/fake/FakeRelease';
import type { IAppParts } from '../../app/src/shell/context';
import { HelpdeskApp } from '../../app/src/shell/HelpdeskApp';
import { DemoBar } from './DemoBar';
import { type IDemoOptions, readOptions, writeOptions } from './options';
import { applyLanguage } from './testLanguage';
import { siteOrigin } from './sampleData';
import { hostThemes } from './themes';
import { texts } from './texts';
import { DemoWorld } from './world';

const OWNER_ID = 51;
/** Set by the build: the live host shows the product only. */
declare const DEMO_HAS_BAR: boolean;

interface ISession {
  world: DemoWorld;
  parts: IAppParts;
  /** A new number mounts the app again, like opening the page in a new browser. */
  key: number;
}

const Demo: React.FC<{ initial: IDemoOptions; firstWorld: DemoWorld; release: FakeRelease }> = ({ initial, firstWorld, release }) => {
  const [options, setOptions] = React.useState(initial);
  const [session, setSession] = React.useState<ISession>(() => ({ world: firstWorld, parts: firstWorld.signIn(initial.personId), key: 0 }));
  const [message, setMessage] = React.useState('');
  const { world } = session;

  const restart = async (next: IDemoOptions, nextWorld: DemoWorld, keepAddress: boolean): Promise<void> => {
    await nextWorld.prepare();
    nextWorld.setNetwork(next.network);
    applyLanguage(next.language);
    // The address of another person's screen would show "This page does not exist".
    window.history.replaceState(null, '', `${window.location.pathname}${writeOptions(next)}${keepAddress ? window.location.hash : '#'}`);
    setMessage('');
    setOptions(next);
    setSession({ world: nextWorld, parts: nextWorld.signIn(next.personId), key: session.key + 1 });
  };

  const change = (values: Partial<IDemoOptions>): void => {
    const next = { ...options, ...values };
    if ('network' in values || 'theme' in values) {
      world.setNetwork(next.network);
      window.history.replaceState(null, '', `${window.location.pathname}${writeOptions(next)}${window.location.hash}`);
      setOptions(next);
      return;
    }
    void restart(next, 'site' in values || 'ai' in values ? new DemoWorld(next, release) : world, !('site' in values) && !('personId' in values));
  };

  // Links to the pretended SharePoint site open the sample file or the article instead.
  const openLink = (event: React.MouseEvent): void => {
    const link = (event.target as Element).closest?.('a');
    if (!link?.href) {
      return;
    }
    const { origin } = new URL(link.href, window.location.href);
    if (origin === 'https://portal.azure.com') {
      event.preventDefault();
      setMessage(texts.portalLink);
    }
    if (origin !== siteOrigin) {
      return;
    }
    event.preventDefault();
    const key = world.findArticle(link.href);
    const file = world.findFile(link.href);
    if (key && !link.href.endsWith('.docx')) {
      window.location.hash = `${/^#\/[a-z]+/.exec(window.location.hash)?.[0] ?? '#/requester'}/knowledge/${key}`;
    } else if (file) {
      const download = document.createElement('a');
      download.href = URL.createObjectURL(file);
      download.download = decodeURIComponent(link.href.split('/').pop() ?? 'file');
      download.click();
      URL.revokeObjectURL(download.href);
    } else {
      setMessage(texts.sharePointLink);
    }
  };

  return (
    <div onClickCapture={openLink}>
      {DEMO_HAS_BAR && <DemoBar options={options} people={world.people} now={world.now()} message={message} onChange={change}
        onSkip={hours => {
          world.skipHours(hours);
          void restart(options, world, true);
        }}
        onReset={() => void restart(options, new DemoWorld(options, release), false)} />}
      <HelpdeskApp key={session.key} parts={session.parts} theme={hostThemes[options.theme]} canFillWindow={!DEMO_HAS_BAR} />
    </div>
  );
};

// The icon font comes from the demo folder, not from a Microsoft server.
initializeIcons('./fonts/', { disableWarnings: true });

async function open(): Promise<void> {
  const element = document.getElementById('demo');
  if (!element) {
    return;
  }
  const release = await FakeRelease.create();
  // The live host opens as the site owner, who holds every role, as an owner does in SharePoint.
  const search = DEMO_HAS_BAR || /[?&]person=/.test(window.location.search) ? window.location.search : `?person=${OWNER_ID}&${window.location.search.slice(1)}`;
  const options = readOptions(search, new DemoWorld({ site: 'ready', ai: 'none' }, release).people.map(person => person.id));
  const world = new DemoWorld(options, release);
  if (!DEMO_HAS_BAR) {
    world.addLowerRoles(options.personId);
  }
  await world.prepare();
  world.setNetwork(options.network);
  applyLanguage(options.language);
  createRoot(element).render(<Demo initial={options} firstWorld={world} release={release} />);
}
open().catch(error => {
  document.body.textContent = String(error);
});
