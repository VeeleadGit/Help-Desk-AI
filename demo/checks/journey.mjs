/**
 * Proves that the demo is one shared helpdesk: an employee creates a ticket, a supervisor answers it, the employee reads the answer.
 * Then the site owner connects the pretended Azure backend step by step, and the employee asks the assistant.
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
  await tab.goto(`${page}?person=51&ai=none#/supervisor/ai`);
  await tab.getByRole('button', { name: 'Set up the assistant' }).first().click();
  const setup = tab.getByRole('dialog');
  const press = (name) => setup.getByRole('button', { name, exact: true }).click();
  const choose = async (label, option) => { await setup.getByLabel(label).click(); await tab.locator('[role=listbox] [role=option]', { hasText: option }).first().click(); };
  await setup.getByText('I accept the cost and data notice').click();
  await press('Accept and continue');
  await press('Check the approvals');
  await setup.getByText('Approved', { exact: true }).first().waitFor();
  await press('Continue');
  await choose('Processing area', 'European Union');
  await choose('Azure region', /./);
  await press('Create in Azure');
  await setup.getByText(/^Azure is creating the resources/).waitFor();
  console.log('ok  the app installs the Bicep template without a code');
  await setup.getByRole('button', { name: 'Verify connection' }).waitFor({ timeout: 40000 });
  await press('Verify connection');
  await setup.getByText('Everything works.').waitFor();
  await press('Save connection');
  await setup.getByText(/^Everyone/).click();
  await press('Apply');
  await tab.getByText('The backend confirmed: Everyone.').waitFor();
  console.log('ok  the connection is tested and saved, and AI is on for everyone');

  await signIn('Tomas Varga');
  await tab.getByRole('button', { name: 'Open Assistant' }).click();
  const panel = tab.getByRole('dialog');
  await panel.getByRole('button', { name: 'I understand' }).click();
  await panel.locator('textarea').last().fill('My VPN does not connect since I changed my password');
  await tab.keyboard.press('Enter');
  await panel.getByRole('link', { name: /Reset the VPN client after a password change/ }).waitFor();
  console.log('ok  the assistant answers the employee and names its source');
  await panel.getByRole('button', { name: 'Create ticket', exact: true }).last().click();
  await tab.locator('[contenteditable=true]').first().waitFor();
  const draft = await tab.locator('[contenteditable=true]').first().innerText();
  assert.match(draft, /My VPN does not connect since I changed my password/);
  assert.doesNotMatch(draft, /sign-in failed|signed out/, 'the suggested ticket names something that the employee did not write');
  console.log('ok  the suggested ticket says only what the employee wrote');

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
