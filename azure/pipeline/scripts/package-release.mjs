// Collects one release: azure/release/<version>/ with all files, and azure/release/release.json with their hashes.
//   node scripts/package-release.mjs --sequence 7 [--advisories file.json] [--previous old-release.json] [--candidate]
//        [--files-base-url https://.../files] [--app-version 1.0.1]
// --app-version: newest version of the SharePoint app that the store ALREADY offers. Administrators then see a notice in an older app.
//   Without it, the value of the previous list stays.
// --candidate allows placeholders, for tests. Without it, any placeholder stops the build.
// This script never signs and never uploads: see sign-release.mjs and README.md.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { backendFile, placeholderProblems, productFile, project, readJson, releaseFiles, sha256 } from './shared.mjs';

const { values } = parseArgs({
  options: {
    sequence: { type: 'string' },
    advisories: { type: 'string' },
    previous: { type: 'string' },
    candidate: { type: 'boolean', default: false },
    output: { type: 'string', default: join(project, 'azure', 'release') },
    package: { type: 'string', default: join(project, 'azure', 'backend', 'out', 'released-package.zip') },
    'files-base-url': { type: 'string' },
    'app-version': { type: 'string' },
    components: { type: 'string', default: join(project, 'azure', 'backend', 'out', 'components.cdx.json') },
  },
});
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const product = readJson(productFile);
const backend = readJson(backendFile);
const sequence = Number(values.sequence);
if (!Number.isSafeInteger(sequence) || sequence < 1) stop('--sequence must be a whole number that is higher than that of the last release.');

const problems = values.candidate ? [] : placeholderProblems(product);
if (problems.length > 0) stop(`Not a release:\n- ${problems.join('\n- ')}`);

const previousList = values.previous ? readJson(values.previous) : null;
if (previousList && previousList.sequence >= sequence) stop(`The last release has number ${previousList.sequence}. The new number must be higher.`);

const sources = {
  'azuredeploy.json': join(project, 'azure', 'infra', 'generated', 'azuredeploy.json'),
  'azuredeploy.update.json': join(project, 'azure', 'infra', 'generated', 'azuredeploy.update.json'),
  'released-package.zip': values.package,
  'backend-components.cdx.json': values.components,
};
const folder = join(values.output, backend.backendVersion);
mkdirSync(folder, { recursive: true });

const files = {};
for (const name of releaseFiles) {
  if (!existsSync(sources[name])) stop(`Missing: ${sources[name]}`);
  const data = readFileSync(sources[name]);
  const target = join(folder, name);
  // A published version is never changed: customers' links and hashes point to it.
  if (existsSync(target) && sha256(readFileSync(target)) !== sha256(data) && !values.candidate) {
    stop(`${name} of version ${backend.backendVersion} exists with other content. Raise the version number.`);
  }
  copyFileSync(sources[name], target);
  files[name] = { sha256: sha256(data), size: data.length };
}
const extra = readdirSync(folder).filter((name) => !releaseFiles.includes(name));
if (extra.length > 0) stop(`Unexpected files in ${folder}: ${extra.join(', ')}`);

const advisories = values.advisories ? readJson(values.advisories) : previousList?.advisories ?? [];
for (const advisory of advisories) {
  for (const field of ['id', 'severity', 'title', 'text', 'affectedVersions']) {
    if (typeof advisory[field] !== 'string') stop(`Advisory ${advisory.id ?? '?'}: the field ${field} is missing.`);
    if (/[<>]/.test(advisory[field])) stop(`Advisory ${advisory.id}: plain text only, no HTML.`);
  }
}

const appVersion = values['app-version'] ?? previousList?.appVersion;
if (appVersion !== undefined && !/^\d{1,5}(\.\d{1,5}){1,3}$/.test(appVersion)) stop('--app-version must look like 1.0.1.');

// The files may live in another, write-once container than release.json, which must be replaceable.
const base = (values['files-base-url'] ?? product.releaseBaseUrl).replace(/\/+$/, '');
if (!/^https:\/\/[^\s?#]+$/.test(base)) stop('The base address of the files must start with https and have no query.');
const list = {
  formatVersion: 1,
  sequence,
  issuedAt: new Date().toISOString(),
  ...(appVersion !== undefined && { appVersion }),
  current: { backendVersion: backend.backendVersion, contractVersion: backend.contractVersion, baseUrl: `${base}/${backend.backendVersion}/`, files },
  previous: previousList && previousList.current.backendVersion !== backend.backendVersion ? previousList.current : previousList?.previous ?? null,
  advisories,
};
writeFileSync(join(values.output, 'release.json'), `${JSON.stringify(list, null, 2)}\n`);
console.log(`${values.candidate ? 'Candidate' : 'Release'} ${backend.backendVersion}, number ${sequence}: ${folder}`);
for (const [name, { sha256: hash, size }] of Object.entries(files)) console.log(`${hash}  ${name}  ${size} bytes`);
