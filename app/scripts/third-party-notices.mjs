/**
 * Lists the packages whose code is in the bundles, with their licence texts.
 *   node scripts/third-party-notices.mjs            writes src/shell/thirdPartyNotices.json, which the app shows under "Licences"
 *   node scripts/third-party-notices.mjs --check    fails when that file is out of date
 *   node scripts/third-party-notices.mjs <file>     writes a text file as well as the check
 * It bundles both entry points once without the SharePoint Framework tools and reads which packages webpack used.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(app, 'package.json'));
const webpack = require('webpack');
const tools = join(app, '..', 'demo', 'tools');
const [argument] = process.argv.slice(2);
const inApp = join(app, 'src', 'shell', 'thirdPartyNotices.json');
// The screen that shows the list is part of the bundle.
if (!argument && !existsSync(inApp)) { writeFileSync(inApp, '[]\n'); }
const work = mkdtempSync(join(tmpdir(), 'notices-'));

const stats = await new Promise((done, fail) => webpack({
  mode: 'production', target: ['web', 'es2020'], context: app, devtool: false, experiments: { css: true },
  entry: { part: './src/webparts/helpdesk/HelpdeskWebPart.ts', library: './src/libraries/helpdeskModule/HelpdeskModule.ts' }, output: { path: work },
  externals: [/^@microsoft\/sp-/, 'react', 'react-dom', 'react-dom/client', 'HelpdeskWebPartStrings'], externalsType: 'commonjs',
  optimization: { concatenateModules: false, minimize: false },
  resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js'], modules: [join(app, 'node_modules')] },
  module: {
    parser: { 'css/module': { namedExports: false, dashedIdents: false } },
    rules: [
      { test: /\.tsx?$/, exclude: /node_modules/, use: join(tools, 'ts-loader.cjs') },
      { test: /\.module\.scss$/, type: 'css/module', use: join(tools, 'scss-loader.cjs') }, { test: /\.m?js$/, resolve: { fullySpecified: false } }
    ]
  }
}, (error, result) => (error || result.hasErrors() ? fail(error ?? new Error(result.toString({ all: false, errors: true }))) : done(result))));
rmSync(work, { recursive: true, force: true });

const folders = new Set();
for (const { resource } of stats.compilation.modules) {
  const found = resource && /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(resource);
  if (found) { folders.add(found[1]); }
}
const missing = [];
const parts = [...folders].map(folder => {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const file = readdirSync(folder).find(entry => /^(licen[cs]e|copying)/i.test(entry));
  if (!file) { missing.push(name); }
  return { name, version, license: license ?? 'not stated', text: file ? readFileSync(join(folder, file), 'utf8').trim() : 'No licence file is in the package.' };
}).sort((a, b) => a.name.localeCompare(b.name));

const json = `${JSON.stringify(parts, null, 2)}\n`;
if (!argument) {
  writeFileSync(inApp, json);
} else if (!existsSync(inApp) || readFileSync(inApp, 'utf8') !== json) {
  console.error('src/shell/thirdPartyNotices.json is out of date: customers would read the licences of other versions. Run "npm run notices".');
  process.exit(1);
}
if (argument && argument !== '--check') {
  writeFileSync(resolve(argument), `Third-party software in the SharePoint package\n\nReact and the SharePoint Framework come from SharePoint itself and are not included.\n\n${
  parts.map(part => `${part.name} ${part.version} (${part.license})`).join('\n')}\n${parts.map(part => `\n${'='.repeat(80)}\n${part.name} ${part.version}\n${'='.repeat(80)}\n${part.text}\n`).join('')}`);
}
console.log(`${parts.length} packages, licences: ${[...new Set(parts.map(part => part.license))].join('; ')}. Without a licence file: ${missing.join(', ') || 'none'}`);
