// Looks for secrets and for content that must not be in the product. Prints file and line, never the value.
// Extra words, such as a former brand, come from the variable FORBIDDEN_WORDS (comma list), so that they are not in the source.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { project } from './shared.mjs';

const skipped = new Set(['node_modules', '.git', '.tools', 'lib', 'lib-commonjs', 'lib-esm', 'lib-dts', 'dist', 'temp', 'out', 'release', 'coverage', 'jest-output', 'app-output']);
const patterns = {
  'private key': /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  'Azure storage key': /AccountKey=[A-Za-z0-9+/]{40,}/,
  'Entra client secret': /\b[A-Za-z0-9_~.-]{3}8Q~[A-Za-z0-9_~.-]{34}\b/,
  'token': /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/,
  'function key in an address': /[?&]code=[A-Za-z0-9_\-/=]{40,}/,
  'shared access signature': /[?&]sig=[A-Za-z0-9%+/=]{40,}/,
  'e-mail address of a real domain': /\b[A-Za-z0-9._%+-]+@(?!(?:[a-z0-9-]+\.)*(?:contoso\.com|fabrikam\.com|example(?:\.com|\.org|\.net)?|contoso\.onmicrosoft\.com|contoso\.test)\b)[a-z0-9-]+\.(?:com|net|org|io|co|in|eu|de|uk)\b/i,
};
const words = (process.env.FORBIDDEN_WORDS ?? '').split(',').map((word) => word.trim().toLowerCase()).filter(Boolean);
// Generated licence texts: they must stay word for word, so the addresses of their authors stay too. All other patterns still apply.
const licenceTexts = join('app', 'src', 'shell', 'thirdPartyNotices.json');
const textFiles = /\.(ts|tsx|js|mjs|cjs|json|ya?ml|ps1|bicep|bicepparam|md|css|scss|html|sh|txt|svg)$/i;
const found = [];

function visit(folder) {
  for (const name of readdirSync(folder)) {
    if (skipped.has(name)) continue;
    const path = join(folder, name);
    if (statSync(path).isDirectory()) visit(path);
    else if (textFiles.test(name) && name !== 'package-lock.json') {
      readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
        for (const [kind, pattern] of Object.entries(patterns)) {
          // The storage emulator has one public key that everybody knows; it opens nothing.
          if (line.includes('devstoreaccount1')) continue;
          if (kind === 'e-mail address of a real domain' && relative(project, path) === licenceTexts) continue;
          if (pattern.test(line)) found.push(`${relative(project, path)}:${index + 1}: ${kind}`);
        }
        if (words.some((word) => line.toLowerCase().includes(word))) found.push(`${relative(project, path)}:${index + 1}: forbidden word`);
      });
    }
  }
}
for (const folder of ['app', 'azure', 'demo', 'docs']) {
  try {
    visit(join(project, folder));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
if (found.length > 0) {
  console.error(found.join('\n'));
  process.exit(1);
}
console.log('No secrets found in app, azure, demo and docs.');
