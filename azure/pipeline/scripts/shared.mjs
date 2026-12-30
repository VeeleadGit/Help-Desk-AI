import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const project = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export const productFile = join(project, 'app', 'src', 'product.json');
export const backendFile = join(project, 'azure', 'infra', 'backend.json');

/** Files of one release folder. The app asks for these names, so they never change. */
export const releaseFiles = ['azuredeploy.json', 'azuredeploy.update.json', 'released-package.zip', 'backend-components.cdx.json'];

/** Signature = base64 of the raw 64-byte ECDSA P-256 value with SHA-256: the format Web Crypto expects in the app. */
export function signatureIsValid(text, signature, publicKeyJwk) {
  const key = createPublicKey({ key: publicKeyJwk, format: 'jwk' });
  if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('The release key must be an ECDSA P-256 key.');
  return verify('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64'));
}

/** Everything that must be real before a release leaves the building. */
export function placeholderProblems(product) {
  const problems = [];
  if (product.nameIsPlaceholder) problems.push('product.json: the product name is still a placeholder');
  if (!product.apiAppId) problems.push('product.json: apiAppId, the app registration of the publisher, is empty');
  if (!product.releasePublicKeyJwk) problems.push('product.json: releasePublicKeyJwk is empty');
  if (!/^https:\/\//.test(product.releaseBaseUrl) || /example\.(com|org|net)/.test(product.releaseBaseUrl)) problems.push('product.json: releaseBaseUrl is not a real address');
  for (const [name, value] of Object.entries(product.publisher)) {
    if (/PLACEHOLDER|example\.(com|org|net)/i.test(value)) problems.push(`product.json: publisher.${name} is still a placeholder`);
  }
  return problems;
}
