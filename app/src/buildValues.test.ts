import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- a script of the build, not part of the app
const { applyEnv, names } = require('../scripts/env') as {
  applyEnv: (product: object, root: string, environment?: Record<string, string>) => string[]; names: string[];
};
const publicKey = { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def' };

function run(content: string, environment: Record<string, string> = {}): Record<string, unknown> {
  const root = mkdtempSync(join(tmpdir(), 'hd-env-'));
  writeFileSync(join(root, '.env'), content);
  const product = JSON.parse(readFileSync(join(__dirname, 'product.json'), 'utf8'));
  applyEnv(product, root, environment);
  return product;
}

describe('Values from .env', () => {
  it('go into the product, and the build server wins', () => {
    const product = run(`# comment\nHELPDESK_PUBLISHER_NAME="Contoso"\nHELPDESK_FILLS_WINDOW=false\nHELPDESK_WEBSITE_URL=\nHELPDESK_RELEASE_PUBLIC_KEY=${JSON.stringify(publicKey)}`,
      { HELPDESK_PUBLISHER_NAME: 'Fabrikam', PATH: 'x' });
    expect(product).toMatchObject({ fillsWindow: false, releasePublicKeyJwk: publicKey, publisher: { name: 'Fabrikam', websiteUrl: 'https://example.com' } });
  });

  it.each([
    ['a private key', `HELPDESK_RELEASE_PUBLIC_KEY=${JSON.stringify({ ...publicKey, d: 'hidden-part' })}`, /PRIVATE key/],
    ['an unknown name, such as a password', 'HELPDESK_API_KEY=hidden-part', /HELPDESK_API_KEY is not known/],
    ['an address without https', 'HELPDESK_PRIVACY_URL=http://hidden-part.example', /https address/]
  ])('refuse %s and never repeat the value', (_name, content, reason) => {
    let message = '';
    try {
      run(content);
    } catch (error) {
      ({ message } = error as Error);
    }
    expect(message).toMatch(reason);
    expect(message).not.toContain('hidden-part');
  });

  it('are all named in the pattern file, without values', () => {
    const lines = readFileSync(join(__dirname, '../.env.example'), 'utf8').split(/\r?\n/).filter(line => line && line[0] !== '#');
    expect(lines).toEqual(names.map(name => `${name}=`).sort((a, b) => lines.indexOf(a) - lines.indexOf(b)));
    expect(lines).toHaveLength(names.length);
  });
});
