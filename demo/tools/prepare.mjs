/** Installs the packages that the demo borrows, when they are missing: those of the app, and those of the data checks. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const folder of [join(root, '..', 'app'), join(root, 'data')]) {
  if (!existsSync(join(folder, 'node_modules'))) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--ignore-scripts', '--no-fund', '--no-audit'], { cwd: folder, stdio: 'inherit', shell: process.platform === 'win32' });
  }
}
