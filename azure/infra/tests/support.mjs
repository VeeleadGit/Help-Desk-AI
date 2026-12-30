import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const tenantId = '11111111-1111-1111-1111-111111111111';
export const subscriptionId = '66666666-6666-6666-6666-666666666666';
export const readJson = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

const bicep = process.env.BICEP ?? 'bicep';

export function encode(prefix, value) {
  const middle = Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
  return `${prefix}.${middle}.${middle.length}`;
}

export function installCode(changes = {}) {
  return encode('HDIN1', {
    v: 1,
    tenantId,
    appId: '22222222-2222-2222-2222-222222222222',
    siteId: 'contoso.sharepoint.com,33333333-3333-3333-3333-333333333333,44444444-4444-4444-4444-444444444444',
    libraryId: '55555555-5555-5555-5555-555555555555',
    origin: 'https://contoso.sharepoint.com',
    ...changes,
  });
}

/**
 * Lets the Bicep tool evaluate the template with Microsoft's own template engine, without Azure.
 * Returns the predicted resources, or throws with the message of the template.
 */
export function evaluate(template, parameters) {
  const folder = mkdtempSync(join(root, 'tests', '.tmp-'));
  try {
    const file = join(folder, 'case.bicepparam');
    const literal = (value) => (typeof value === 'string' ? `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'` : String(value));
    const lines = Object.entries(parameters).map(([name, value]) => `param ${name} = ${literal(value)}`);
    writeFileSync(file, `using '../../${template}'\n${lines.join('\n')}\n`);
    try {
      execFileSync(
        bicep,
        ['snapshot', file, '--mode', 'overwrite', '--tenant-id', tenantId, '--subscription-id', subscriptionId, '--resource-group', 'rg-helpdesk', '--location', 'westeurope', '--deployment-name', 'test'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch (error) {
      throw new Error(`${error.stdout}${error.stderr}`);
    }
    return JSON.parse(readFileSync(join(folder, 'case.snapshot.json'), 'utf8'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
