// Builds everything for a first installation in a TEST tenant and a TEST subscription, without a marketplace release:
//   node azure/pipeline/make-setup-kit.mjs --account <storage account name> --key <private key.pem> --output <folder> [--app-version 1.0.1] [--sequence 1]
// Result in the output folder:
//   helpdesk-app-<version>-test.sppkg   the app; it trusts only the test key and reads only the test address
//   azure-setup-files.zip                signed test release and the script that puts it into a storage account of the test subscription
// Not for customers: names are placeholders. The project itself is not changed.
// The private key is created when the file is missing. Keep it outside the project; the next test release needs the same key.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { project, readJson } from './scripts/shared.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    account: { type: 'string' }, key: { type: 'string' }, output: { type: 'string' }, 'app-version': { type: 'string', default: '1.0.1' }, sequence: { type: 'string', default: '1' }
  }
});
const stop = message => { console.error(message); process.exit(1); };
if (!/^[a-z0-9]{3,24}$/.test(values.account ?? '')) stop('--account: 3 to 24 small letters and digits, unique in all of Azure.');
if (!values.key || !values.output) stop('Give --key and --output.');
if (!/^\d+\.\d+\.\d+$/.test(values['app-version'])) stop('--app-version must look like 1.0.1.');
const keyFile = resolve(values.key);
if (!keyFile.startsWith('/') || keyFile.startsWith(`${project}/`)) stop('Keep the private key outside the project folder.');
if (!existsSync(keyFile)) {
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  console.log(`New test key: ${keyFile}`);
}
const { kty, crv, x, y } = createPublicKey(createPrivateKey(readFileSync(keyFile))).export({ format: 'jwk' });

const output = resolve(values.output);
mkdirSync(output, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'helpdesk-test-kit-'));
const run = (command, args, options = {}) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 26, ...options });
try {
  // The app, in a copy, with the test key and the test address.
  const app = join(work, 'app');
  const skip = new Set(['node_modules', 'lib', 'lib-commonjs', 'lib-dts', 'dist', 'temp', 'release', 'jest-output', 'solution']);
  cpSync(join(project, 'app'), app, { recursive: true, filter: source => !skip.has(basename(source)) });
  symlinkSync(join(project, 'app', 'node_modules'), join(app, 'node_modules'));
  const productFile = join(app, 'src', 'product.json');
  const product = { ...readJson(productFile), releaseBaseUrl: `https://${values.account}.blob.core.windows.net/index`, releasePublicKeyJwk: { kty, crv, x, y } };
  writeFileSync(productFile, `${JSON.stringify(product, null, 2)}\n`);
  const packageJson = join(app, 'package.json');
  writeFileSync(packageJson, `${JSON.stringify({ ...readJson(packageJson), version: values['app-version'] }, null, 2)}\n`);
  run('node', ['scripts/sync-product.js'], { cwd: app });
  run('bash', ['scripts/isolated-build.sh', join(work, 'package')], { cwd: app });
  copyFileSync(join(work, 'package', 'helpdesk-app.sppkg'), join(output, `helpdesk-app-${values['app-version']}-test.sppkg`));

  // The release, signed with the test key and checked in the same way as the app checks it.
  const kit = join(work, 'azure-setup-files');
  const release = join(kit, 'release');
  writeFileSync(join(work, 'public.jwk.json'), JSON.stringify({ kty, crv, x, y }));
  run('node', [join(here, 'scripts/package-release.mjs'), '--candidate', '--sequence', values.sequence, '--output', release, '--files-base-url', `https://${values.account}.blob.core.windows.net/files`]);
  run('node', [join(here, 'scripts/sign-release.mjs'), '--output', release, '--test-key', keyFile]);
  process.stdout.write(run('node', [join(here, 'scripts/verify-release.mjs'), '--from', release, '--public-key', join(work, 'public.jwk.json')]));
  writeFileSync(join(kit, 'publish-setup-files.sh'), readFileSync(join(here, 'publish-setup-files.sh'), 'utf8').replace('__ACCOUNT__', values.account), { mode: 0o755 });
  const zip = join(output, 'azure-setup-files.zip');
  rmSync(zip, { force: true });
  run('zip', ['-qr', zip, 'azure-setup-files'], { cwd: work });
  console.log(`Ready: ${output}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
