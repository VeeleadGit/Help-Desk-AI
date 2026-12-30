// Signs azure/release/release.json. The result is release.json.sig.
//   Production: node scripts/sign-release.mjs --vault <key vault> --key <name>
//     The private key never leaves Azure Key Vault. Azure CLI must be signed in with the right "Key Vault Crypto User" only.
//   Tests:      node scripts/sign-release.mjs --test-key key.pem
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { productFile, project, readJson, signatureIsValid } from './shared.mjs';

const { values } = parseArgs({
  options: {
    output: { type: 'string', default: join(project, 'azure', 'release') },
    vault: { type: 'string' },
    key: { type: 'string' },
    'test-key': { type: 'string' },
  },
});
const file = join(values.output, 'release.json');
const data = readFileSync(file);

let signature;
if (values.vault && values.key) {
  const digest = createHash('sha256').update(data).digest('base64');
  const result = execFileSync('az', ['keyvault', 'key', 'sign', '--vault-name', values.vault, '--name', values.key, '--algorithm', 'ES256', '--digest', digest, '--query', 'signature', '--output', 'tsv'], { encoding: 'utf8' });
  signature = Buffer.from(result.trim(), result.includes('-') || result.includes('_') ? 'base64url' : 'base64');
  const { releasePublicKeyJwk } = readJson(productFile);
  if (!releasePublicKeyJwk || !signatureIsValid(data, signature.toString('base64'), releasePublicKeyJwk)) {
    console.error('The signature does not fit releasePublicKeyJwk in app/src/product.json. The app would refuse this release.');
    process.exit(1);
  }
} else if (values['test-key']) {
  signature = sign('sha256', data, { key: createPrivateKey(readFileSync(values['test-key'])), dsaEncoding: 'ieee-p1363' });
} else {
  console.error('Give --vault and --key, or --test-key.');
  process.exit(1);
}
if (signature.length !== 64) throw new Error(`Unexpected signature length ${signature.length}`);
writeFileSync(`${file}.sig`, `${signature.toString('base64')}\n`);
console.log(`Signed: ${file}.sig`);
