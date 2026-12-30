/** Opens the built demo in Chromium. Playwright is not part of the project: it is taken from the global packages. */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const fromApp = createRequire(join(root, '..', 'app', 'package.json'));

export function findDemo(folder = join(root, 'dist')) {
  const page = join(folder, 'index.html');
  if (!existsSync(page)) { console.error('Run "node build.mjs" first.'); process.exit(1); }
  return page;
}

export function launchBrowser() {
  let playwright;
  try { playwright = fromApp('playwright'); } catch { playwright = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright'); }
  // This proxy does not exist: a check must never reach another server.
  return playwright.chromium.launch({ proxy: { server: 'http://127.0.0.1:9' } });
}
