/**
 * Builds the demo to static files: `node build.mjs [target folder]` (default: dist).
 * `--partial` builds although a screen is missing or broken; that screen then shows an error in the demo.
 * All packages come from ../app/node_modules. Open dist/index.html directly, or put the folder on any web server.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { app, createConfig, modules, root } from './tools/config.mjs';

const webpack = createRequire(join(app, 'package.json'))('webpack');
const out = resolve(process.argv.slice(2).find(value => !value.startsWith('--')) ?? join(root, 'dist'));
if (out === root || root.startsWith(`${out}/`)) {
  console.error('The target folder is emptied before the build. Choose a folder of its own.');
  process.exit(1);
}
const isPartial = process.argv.includes('--partial');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
webpack(createConfig(out, { isPartial }), (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error ?? stats.toString({ all: false, errors: true, colors: false }));
    if (error || !isPartial) {
      process.exitCode = 1;
      return;
    }
    console.error('PARTIAL demo: the parts above do not work.');
  }
  cpSync(join(root, 'src', 'index.html'), join(out, 'index.html'));
  cpSync(join(modules, '@fluentui', 'font-icons-mdl2', 'fonts'), join(out, 'fonts'), { recursive: true });
  const warnings = stats.toString({ all: false, warnings: true, colors: false });
  console.log(`${warnings ? `${warnings}\n` : ''}Demo built: open ${join(out, 'index.html')}`);
});
