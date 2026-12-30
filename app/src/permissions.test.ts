import { readFileSync } from 'fs';
import { join } from 'path';
import { product } from './product';

/** Every permission that the package asks for applies to the whole organization, so a new one needs a decision first. */
it('asks for the API of the assistant, for sending e-mail and for installing in Azure as the signed-in person, and for nothing else', () => {
  const { solution } = JSON.parse(readFileSync(join(__dirname, '../config/package-solution.json'), 'utf8'));
  expect(solution.webApiPermissionRequests).toEqual([{ resource: product.apiName, scope: product.apiScope }, { resource: 'Microsoft Graph', scope: 'Mail.Send' },
    // Azure Resource Manager, by its ID because Microsoft renamed it. Used by ai/admin/AzureApi.ts only (D38, D39).
    { resource: '797f4846-ba00-4fd7-ba43-dac1f8f63013', scope: 'user_impersonation' }]);
});
