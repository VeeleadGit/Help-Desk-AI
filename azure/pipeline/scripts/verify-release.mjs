// Checks a release as the app does: signature, then every hash. Works on a folder or on the published address.
//   node scripts/verify-release.mjs --from <folder or https address> [--public-key key.jwk.json]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { productFile, project, readJson, releaseFiles, sha256, signatureIsValid } from './shared.mjs';

const { values } = parseArgs({
  options: { from: { type: 'string', default: join(project, 'azure', 'release') }, 'public-key': { type: 'string' } },
});
const online = /^https:\/\//.test(values.from);
async function load(name, base = values.from) {
  if (!online) return readFileSync(join(values.from, name));
  const response = await fetch(`${base.replace(/\/+$/, '')}/${name}`, { redirect: 'error', cache: 'no-store' });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  if (response.headers.get('access-control-allow-origin') !== '*') throw new Error(`${name}: the host does not allow other origins; the Azure portal and the app could not read it.`);
  return Buffer.from(await response.arrayBuffer());
}
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const key = values['public-key'] ? readJson(values['public-key']) : readJson(productFile).releasePublicKeyJwk;
if (!key) fail('There is no public key: app/src/product.json, releasePublicKeyJwk.');
const text = await load('release.json');
if (!signatureIsValid(text, (await load('release.json.sig')).toString('utf8').trim(), key)) fail('WRONG SIGNATURE. Do not publish or use this release.');

const list = JSON.parse(text);
for (const release of [list.current, list.previous].filter(Boolean)) {
  if (release === list.previous && !online) continue;
  const names = Object.keys(release.files);
  if (release === list.current && names.sort().join() !== [...releaseFiles].sort().join()) fail('The list of files is not complete.');
  for (const name of names) {
    const data = online ? await load(name, release.baseUrl) : await load(`${release.backendVersion}/${name}`);
    if (sha256(data) !== release.files[name].sha256) fail(`WRONG HASH: ${release.backendVersion}/${name}`);
  }
}
console.log(`Release ${list.current.backendVersion}, number ${list.sequence}, issued ${list.issuedAt}: signature and hashes are right.`);
