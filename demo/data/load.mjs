/** Reads the generated sample files from disk. */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA } from './schema.mjs';

export const DATA_FOLDER = dirname(fileURLToPath(import.meta.url));
const read = (path) => JSON.parse(readFileSync(join(DATA_FOLDER, path), 'utf8'));

/** HD_AIConnection has no sample rows: the demo starts without a connection, and the AI area owns their shape. */
export function loadData() {
  const lists = Object.fromEntries(Object.keys(SCHEMA).map((name) => [name, existsSync(join(DATA_FOLDER, 'lists', `${name}.json`)) ? read(`lists/${name}.json`) : []]));
  return {
    site: read('site.json'), users: read('users.json'), groups: read('groups.json'), lists,
    fixtures: read('ai/fixtures.json'), testArticles: read('ai/test-articles.json'), conversations: read('ai/conversations.json'),
    hasFile: (path) => existsSync(join(DATA_FOLDER, 'files', path)),
  };
}
