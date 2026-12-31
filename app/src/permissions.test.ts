import { readFileSync } from 'fs';
import { join } from 'path';

/** Every permission that the package asks for applies to the whole organization, so a new one needs a decision first. */
it('asks for sending e-mail as the signed-in person, and for nothing else', () => {
  const { solution } = JSON.parse(readFileSync(join(__dirname, '../config/package-solution.json'), 'utf8'));
  expect(solution.webApiPermissionRequests).toEqual([{ resource: 'Microsoft Graph', scope: 'Mail.Send' }]);
});
