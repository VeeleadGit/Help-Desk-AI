import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, webcrypto } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { placeholderProblems, productFile, readJson, releaseFiles } from '../scripts/shared.mjs';

const folder = mkdtempSync(join(tmpdir(), 'release-test-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const run = (script, ...args) => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(`../scripts/${script}`, import.meta.url)), ...args], { encoding: 'utf8' });
  return { ok: result.status === 0, text: result.stdout + result.stderr };
};

const zip = join(folder, 'code.zip');
const components = join(folder, 'components.json');
writeFileSync(zip, 'PK test');
writeFileSync(components, '{}');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = join(folder, 'key.pem');
const jwk = join(folder, 'key.jwk.json');
writeFileSync(pem, privateKey.export({ type: 'pkcs8', format: 'pem' }));
writeFileSync(jwk, JSON.stringify(publicKey.export({ format: 'jwk' })));

function release(name, sequence, ...more) {
  const output = join(folder, name);
  const made = run('package-release.mjs', '--candidate', '--sequence', String(sequence), '--output', output, '--package', zip, '--components', components, ...more);
  assert.ok(made.ok, made.text);
  const signed = run('sign-release.mjs', '--output', output, '--test-key', pem);
  assert.ok(signed.ok, signed.text);
  return output;
}
const check = (output) => run('verify-release.mjs', '--from', output, '--public-key', jwk);

test('a release holds all files, and the signature and hashes are right', () => {
  const output = release('one', 1);
  const list = readJson(join(output, 'release.json'));
  assert.deepEqual(Object.keys(list.current.files).sort(), [...releaseFiles].sort());
  assert.match(list.current.baseUrl, /\/$/);
  assert.ok(check(output).ok, check(output).text);
});

test('the app can check the signature with Web Crypto', async () => {
  const output = release('browser', 1);
  const key = await webcrypto.subtle.importKey('jwk', readJson(jwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signature = Buffer.from(readFileSync(join(output, 'release.json.sig'), 'utf8').trim(), 'base64');
  const text = readFileSync(join(output, 'release.json'));
  assert.equal(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, text), true);
});

test('a changed file, a changed list and a foreign key are found', () => {
  const { backendVersion } = readJson(join(release('changed', 1), 'release.json')).current;
  const output = join(folder, 'changed');
  appendFileSync(join(output, backendVersion, 'azuredeploy.json'), ' ');
  assert.match(check(output).text, /WRONG HASH/);
  const second = release('list', 1);
  appendFileSync(join(second, 'release.json'), ' ');
  assert.match(check(second).text, /WRONG SIGNATURE/);
  const third = release('foreign', 1);
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  writeFileSync(join(folder, 'other.pem'), other);
  assert.ok(run('sign-release.mjs', '--output', third, '--test-key', join(folder, 'other.pem')).ok);
  assert.match(check(third).text, /WRONG SIGNATURE/);
});

test('the number must rise', () => {
  const first = join(release('rise', 5), 'release.json');
  const lower = run('package-release.mjs', '--candidate', '--sequence', '5', '--previous', first, '--output', join(folder, 'x'), '--package', zip, '--components', components);
  assert.ok(!lower.ok);
  assert.match(lower.text, /must be higher/);
});

test('the version of the app is optional, checked and kept by later lists', () => {
  const read = (output) => readJson(join(output, 'release.json'));
  assert.ok(!('appVersion' in read(release('app-none', 1))));
  const first = release('app-one', 1, '--app-version', '1.0.1');
  assert.equal(read(first).appVersion, '1.0.1');
  assert.equal(read(release('app-two', 2, '--previous', join(first, 'release.json'))).appVersion, '1.0.1');
  const wrong = run('package-release.mjs', '--candidate', '--sequence', '1', '--app-version', 'latest', '--output', join(folder, 'w'), '--package', zip, '--components', components);
  assert.match(wrong.text, /must look like/);
});

test('security notices are plain text with all fields', () => {
  const file = join(folder, 'advisories.json');
  const notice = { id: 'A-1', severity: 'high', title: 'Update now', text: 'Install 1.0.1.', affectedVersions: '1.0.0' };
  writeFileSync(file, JSON.stringify([notice]));
  assert.deepEqual(readJson(join(release('notice', 1, '--advisories', file), 'release.json')).advisories, [notice]);
  writeFileSync(file, JSON.stringify([{ ...notice, text: '<img src=x>' }]));
  const refused = run('package-release.mjs', '--candidate', '--sequence', '1', '--advisories', file, '--output', join(folder, 'y'), '--package', zip, '--components', components);
  assert.match(refused.text, /plain text only/);
});

test('a real release stops while names, addresses or the key are placeholders', () => {
  const product = readJson(productFile);
  const real = {
    ...product,
    nameIsPlaceholder: false,
    apiAppId: '44444444-4444-4444-8444-444444444444',
    releasePublicKeyJwk: { kty: 'EC' },
    releaseBaseUrl: 'https://files.contoso.test/helpdesk',
    publisher: Object.fromEntries(Object.keys(product.publisher).map((name) => [name, 'https://contoso.test'])),
  };
  assert.deepEqual(placeholderProblems(real), []);
  assert.equal(placeholderProblems({ ...real, releasePublicKeyJwk: null }).length, 1);
  assert.equal(placeholderProblems({ ...real, apiAppId: null }).length, 1);
  if (placeholderProblems(product).length > 0) {
    const refused = run('package-release.mjs', '--sequence', '1', '--output', join(folder, 'z'), '--package', zip, '--components', components);
    assert.match(refused.text, /Not a release/);
  }
});
