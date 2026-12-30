// Compiles the Bicep files to ARM JSON.
//   node scripts/build.mjs           writes generated/
//   node scripts/build.mjs --check   fails if generated/ is out of date
// The Bicep command is taken from the variable BICEP, or from the path.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bicep = process.env.BICEP ?? 'bicep';
const checkOnly = process.argv.includes('--check');
const readJson = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

/** Compiles one file. Any warning of the compiler or linter stops the build. */
function compile(file) {
  const run = (args) => execFileSync(bicep, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const lint = run(['lint', file, '--diagnostics-format', 'sarif']);
  const findings = JSON.parse(lint).runs.flatMap((entry) => entry.results ?? []);
  if (findings.length > 0) {
    throw new Error(`${file}: ${findings.map((finding) => `${finding.ruleId}: ${finding.message.text}`).join('\n')}`);
  }
  const text = run(['build', file, '--stdout']);
  return `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
}

function sourcesAgree() {
  const backend = readJson('backend.json');
  const product = readJson('../../app/src/product.json');
  const backendPackage = readJson('../backend/package.json');
  if (backend.backendVersion !== backendPackage.version) {
    throw new Error(`backend.json says ${backend.backendVersion}, azure/backend/package.json says ${backendPackage.version}.`);
  }
  if (backend.contractVersion !== product.contractVersion) {
    throw new Error('The contract version differs between backend.json and app/src/product.json.');
  }
}

mkdirSync(join(root, 'generated'), { recursive: true });
sourcesAgree();
const results = {
  'azuredeploy.json': compile('main.bicep'),
  'azuredeploy.update.json': compile('update.bicep'),
  // For the direct link only; not part of the signed release, because the app never loads it.
  'azuredeploy.direct.json': compile('direct.bicep'),
};

let outOfDate = false;
for (const [name, text] of Object.entries(results)) {
  const file = join(root, 'generated', name);
  if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
  outOfDate = true;
  if (!checkOnly) writeFileSync(file, text);
  console.log(`${checkOnly ? 'Out of date' : 'Written'}: generated/${name}`);
}
if (checkOnly && outOfDate) {
  console.error('Run "node scripts/build.mjs" and commit the result.');
  process.exit(1);
}
console.log('Templates are up to date.');
