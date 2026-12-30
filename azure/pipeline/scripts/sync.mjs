// Checks that the app package asks for the API of the publisher with exactly the name, scope and ID of product.json.
//   node scripts/sync.mjs --check
import { join } from 'node:path';
import { productFile, project, readJson } from './shared.mjs';

const { apiName, apiScope, apiAppId } = readJson(productFile);
const requests = readJson(join(project, 'app', 'config', 'package-solution.json')).solution.webApiPermissionRequests ?? [];
if (!requests.some(({ resource, scope, appId }) => resource === apiName && scope === apiScope && (appId ?? null) === (apiAppId ?? null))) {
  console.error(`package-solution.json does not request "${apiName}" / "${apiScope}" of ${apiAppId ?? 'an application without an ID'}. Run "npm run sync-product" in app.`);
  process.exit(1);
}
console.log('Names agree.');
