/**
 * Proves that the demo is one shared helpdesk: an employee creates a ticket, a supervisor answers it, the employee reads the answer.
 * At the end, an empty site is set up.
 * `node checks/journey.mjs [--dist folder]`
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { findDemo, launchBrowser } from './browser.mjs';

const distIndex = process.argv.indexOf('--dist');
const page = pathToFileURL(findDemo(distIndex > 0 ? process.argv[distIndex + 1] : undefined));
const browser = await launchBrowser();
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const tab = await context.newPage();
  tab.setDefaultTimeout(10000);
  tab.on('pageerror', (error) => errors.push(error.message));
  const signIn = (name) => tab.locator('[data-demo=person]').selectOption({ label: name });
  const goTo = (hash) => tab.evaluate((value) => { window.location.hash = value; }, hash);

  await tab.goto(`${page}?person=12#/requester/tickets/new`);
  await tab.getByLabel(/^(Subject|Title)/).fill('Keyboard types double letters');
  await tab.locator('[contenteditable=true]').first().fill('Since this morning every letter appears twice.');
  for (const label of [/^Category/, /^Sub-category/]) {
    const list = tab.getByLabel(label).first();
    if (await list.count() && await list.isEnabled()) { await list.click(); await tab.locator('[role=listbox] [role=option]').nth(label.source.includes('Sub') ? 1 : 3).click(); }
  }
  await tab.locator('#hd-main').getByRole('button', { name: /^(Create|Send|Submit)/ }).last().click();
  await tab.getByRole('heading', { name: /Keyboard types double letters/ }).waitFor();
  const number = /HD-(\d+)/.exec(await tab.locator('h1').innerText())[1];
  console.log(`ok  employee created HD-${number}`);

  await signIn('Imran Qureshi');
  await tab.waitForTimeout(500);
  await goTo(`#/supervisor/tickets/${number}`);
  await tab.getByRole('heading', { name: /Keyboard types double letters/ }).waitFor();
  console.log('ok  the supervisor finds the ticket');
  await tab.locator('[contenteditable=true]').first().fill('Please try another keyboard and tell us the result.');
  await tab.getByRole('button', { name: /^Send/ }).click();
  await tab.getByText('Please try another keyboard and tell us the result.').first().waitFor();

  await signIn('Tomas Varga');
  await tab.waitForTimeout(500);
  await goTo(`#/requester/tickets/${number}`);
  await tab.getByText('Please try another keyboard and tell us the result.').first().waitFor();
  console.log('ok  the employee reads the answer');

  await signIn('Felix Brandt');
  await tab.getByText('You do not have access to this helpdesk yet').waitFor();
  console.log('ok  a person without a role sees nothing');

  await tab.goto('about:blank');
  await tab.goto(`${page}?person=51&site=empty`);
  await tab.getByRole('heading', { name: 'Set up the helpdesk' }).waitFor();
  await tab.getByText('Everybody in the organization, without guests').click();
  await tab.getByRole('button', { name: 'Start setup' }).click();
  await tab.getByRole('button', { name: 'Open the helpdesk' }).click();
  await tab.locator('#hd-main').waitFor();
  await goTo('#/supervisor/configuration');
  await tab.getByRole('heading', { name: 'Categories' }).waitFor();
  assert.ok(await tab.locator('#hd-main tbody tr').count() >= 5, 'the starter categories are missing');
  await signIn('Tomas Varga');
  await tab.getByRole('button', { name: 'New ticket' }).waitFor();
  console.log('ok  the site owner sets up an empty site, and employees can start');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
