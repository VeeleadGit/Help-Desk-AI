/**
 * Runs the finished package in Chromium: `node scripts/check-package.mjs [file.sppkg]`.
 * The page stands in for SharePoint: it supplies React and the Framework parts named in the manifest, and answers requests from
 * the simulated SharePoint of the tests. This proves that the bundles load and work together. It does not prove SharePoint.
 * Playwright with Chromium must be installed as a global package.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(app, 'package.json'));
const packageFile = resolve(process.argv[2] ?? join(app, 'sharepoint', 'solution', 'helpdesk-app.sppkg'));
const work = mkdtempSync(join(tmpdir(), 'package-check-'));
const { version } = require('./package.json');
const ORIGIN = 'https://contoso.sharepoint.com';
const PAGE = `${ORIGIN}/sites/helpdesk/SitePages/Helpdesk.aspx`;

const unzip = async () => {
  const zip = await require('jszip').loadAsync(readFileSync(packageFile));
  return Object.fromEntries(await Promise.all(Object.values(zip.files).filter(entry => !entry.dir).map(async entry => [entry.name, await entry.async('nodebuffer')])));
};

const bundleServer = () => new Promise((done, fail) => {
  const webpack = require('webpack');
  const tools = join(app, '..', 'demo', 'tools');
  webpack({
    mode: 'development', devtool: false, target: ['web', 'es2020'], context: app, entry: './scripts/package-check/server.ts',
    output: { path: work, filename: 'server.js' }, resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js'], modules: [join(app, 'node_modules')] },
    module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: join(tools, 'ts-loader.cjs') }, { test: /\.m?js$/, resolve: { fullySpecified: false } }] }
  }, (error, stats) => (error || stats.hasErrors() ? fail(error ?? new Error(stats.toString({ all: false, errors: true }))) : done()));
});

const playwright = () => {
  try { return require('playwright'); } catch {
    return createRequire(join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x.js'))('playwright');
  }
};

const files = await unzip();
const assets = Object.keys(files).filter(name => name.startsWith('ClientSideAssets/') && !name.endsWith('.config.xml'));
const manifests = Object.keys(files).filter(name => /(WebPart|Library)_.*\.xml$/.test(name)).map(name =>
  JSON.parse(/ComponentManifest="([^"]*)"/.exec(files[name].toString('utf8'))[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')));
await bundleServer();

// Both bundles share one list of modules on the page, so a module must have the same code in every file (config/webpack-patch.js).
const versions = new Map();
for (const name of assets.filter(item => /\/chunk\..*\.js$/.test(item))) {
  const source = files[name].toString('utf8');
  let modules;
  new Function('self', source)({ [/webpackJsonp\w*/.exec(source)[0]]: { push: chunk => { [, modules] = chunk; } } });
  for (const [id, code] of Object.entries(modules)) { versions.set(id, (versions.get(id) ?? new Set()).add(String(code))); }
}
const different = [...versions].filter(([, codes]) => codes.size > 1).map(([id]) => id);
assert.deepEqual(different, [], 'modules with the same number and different code');
console.log(`ok  ${versions.size} modules, each with one version in all script files`);

const types = { '.js': 'text/javascript', '.png': 'image/png', '.html': 'text/html' };
const own = {
  'react.js': join(app, 'node_modules/react/umd/react.production.min.js'), 'react-dom.js': join(app, 'node_modules/react-dom/umd/react-dom.production.min.js'),
  'host.js': join(app, 'scripts/package-check/host.js'), 'server.js': join(work, 'server.js')
};
const html = `<!doctype html><html lang="en"><head><title>Check</title></head><body><div id="part"></div>${Object.keys(own).map(name => `<script src="/check/${name}"></script>`).join('')}</body></html>`;

// Fluent UI 8 registers an `unload` listener, which Chromium no longer allows. It has no effect on the app.
const KNOWN = /Permissions policy violation: unload/;
const browser = await playwright().chromium.launch({ proxy: { server: 'http://127.0.0.1:9' } });
const errors = [];
const loaded = new Map();
/** Files whose name contains this text arrive half a second later. */
let delayed = '';
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(`page: ${error.message}`));
  page.on('console', message => message.type() === 'error' && !KNOWN.test(message.text()) && errors.push(`console: ${message.text()}`));
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    const name = pathname.split('/').pop();
    if (origin === ORIGIN && pathname === new URL(PAGE).pathname) { return route.fulfill({ contentType: 'text/html', body: html }); }
    if (origin === ORIGIN && pathname.startsWith('/check/') && own[name]) { return route.fulfill({ contentType: 'text/javascript', body: readFileSync(own[name]) }); }
    const asset = `ClientSideAssets/${name}`;
    if (origin === ORIGIN && pathname.startsWith('/assets/') && files[asset]) {
      loaded.set(name, files[asset].length);
      const answer = () => route.fulfill({ contentType: types[extname(name)] ?? 'application/octet-stream', body: files[asset] });
      return delayed && name.includes(delayed) ? void setTimeout(answer, 500) : answer();
    }
    // Icon fonts come from Microsoft's own server; every other address would be a fault.
    const font = join(app, 'node_modules/@fluentui/font-icons-mdl2/fonts', name);
    if (extname(name) === '.woff' && existsSync(font)) { return route.fulfill({ contentType: 'font/woff', headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(font) }); }
    if (/res(-\d)?\.cdn\.office\.net|static2\.sharepointonline\.com|spoprod-a\.akamaihd\.net|res\.sharepointonline\.com/.test(new URL(route.request().url()).host)) { return route.abort(); }
    errors.push(`request: ${route.request().url()}`);
    return route.abort();
  });
  await page.goto(PAGE);

  const load = async kind => {
    const { loaderConfig } = manifests.find(item => item.componentType === kind);
    const { entryModuleId, scriptResources } = loaderConfig;
    for (const [name, resource] of Object.entries(scriptResources)) {
      if (resource.type === 'path' && name !== entryModuleId) { await page.evaluate(([url, key]) => window.loadComponent(url, key), [`/assets/${resource.path}`, name]); }
    }
    await page.evaluate(async ([url, key]) => { window[key] = await window.loadComponent(url); }, [`/assets/${scriptResources[entryModuleId].path}`, kind]);
  };
  const signIn = async (user, hash) => {
    await page.evaluate(async ([email, address, appVersion]) => {
      window.openedPart?.onDispose();
      window.packageCheck.user = `${email}@example.com`;
      window.location.hash = address;
      window.openedPart = await window.openWebPart(window.WebPart.default, appVersion);
    }, [user, hash, version]);
  };
  const step = text => console.log(`ok  ${text}`);
  const button = name => page.getByRole('button', { name, exact: true });

  await load('WebPart');
  await signIn('olga.owner', '');
  await button('Start setup').click();
  const setup = page.getByRole('dialog');
  await setup.getByRole('table').waitFor();
  await setup.getByRole('combobox', { name: /^Employees(?! who)/ }).click();
  await page.getByRole('option', { name: 'Everybody in the organization' }).click();
  await button('Set up application').click();
  await page.getByText(/The helpdesk is ready/).waitFor({ timeout: 120000 });
  await button('Open the helpdesk').click();
  await page.getByRole('link', { name: 'Ticket rules' }).waitFor();
  const start = [...loaded.values()].reduce((sum, size) => sum + size, 0);
  step('the site owner sets the site up and lands in the supervisor area');

  for (const [user, role, paths] of [
    ['olga.owner', 'supervisor', ['admin', 'people', 'dashboard', 'tickets', 'knowledge', 'knowledge-management', 'performance', 'due-dates', 'analytics', 'reports', 'audit', 'configuration', 'ai', 'setup', 'notifications', 'search?q=vpn', 'licences']],
    ['rita.requester', 'requester', ['home', 'tickets', 'knowledge', 'notifications']]
  ]) {
    await signIn(user, `#/${role}/${paths[0]}`);
    for (const path of paths) {
      await page.evaluate(value => { window.location.hash = value; }, `#/${role}/${path}`);
      await page.locator('main h1').waitFor();
      await page.waitForFunction(() => !document.querySelector('main .ms-Spinner'));
      assert.equal(await page.getByText(/Something went wrong|stopped working|could not be completed/).count(), 0, `${role}/${path} shows an error`);
    }
    step(`${paths.length} screens as ${role}`);
  }
  await page.evaluate(() => { window.location.hash = '#/requester/tickets/new'; });
  await page.getByLabel('Subject').fill('Screen stays black');
  await page.locator('[contenteditable=true]').first().fill('Since this morning.');
  await page.getByLabel(/^Category/).click();
  await page.locator('[role=listbox] [role=option]').nth(1).click();
  const sub = page.getByLabel(/^Sub-category/);
  if (await sub.count() && await sub.isEnabled()) { await sub.click(); await page.locator('[role=listbox] [role=option]').nth(1).click(); }
  await button('Send ticket').click();
  await page.getByRole('heading', { name: /Screen stays black/ }).waitFor();
  step('a requester creates a ticket');

  await page.evaluate(() => {
    const { server } = window.packageCheck.world;
    server.group('HD-Agents').members.push(server.users.find(user => user.email === 'alex.agent@example.com').id);
  });
  await signIn('alex.agent', '#/agent/dashboard');
  for (const path of ['dashboard', 'tickets?queue=unassigned', 'tickets/1', 'tickets/new', 'reports']) {
    await page.evaluate(value => { window.location.hash = value; }, `#/agent/${path}`);
    await page.locator('main h1').waitFor();
    await page.waitForFunction(() => !document.querySelector('main .ms-Spinner'));
    assert.equal(await page.getByText(/Something went wrong|stopped working|could not be completed/).count(), 0, `agent/${path} shows an error`);
  }
  step('5 screens as agent');

  await signIn('olga.owner', '#/supervisor/people?role=agent');
  await page.getByRole('combobox', { name: /^Find a person or group/ }).fill('Bea');
  await page.getByRole('listbox').getByRole('option').first().click();
  await button('Add').click();
  await page.getByRole('table', { name: 'Agents' }).getByText('Bea Agent').waitFor();
  await page.getByRole('button', { name: 'Remove Bea Agent' }).click();
  await page.locator('[role=dialog], [role=alertdialog]').getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('table', { name: 'Agents' }).getByText('Bea Agent').waitFor({ state: 'detached' });
  step('the People page adds a person to the SharePoint group and removes the person again');

  await signIn('olga.owner', '#/supervisor/knowledge-management/new');
  await page.locator('main h1').waitFor();
  await page.getByLabel('Use a Word document (.docx)').check({ force: true });
  await page.getByLabel('Title').fill('Start a black screen');
  await page.getByLabel(/^Category/).click();
  await page.locator('[role=listbox] [role=option]').first().click();
  await page.locator('main input[type=file]').first()
    .setInputFiles({ name: 'guide.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await wordFile('Hold the power button for ten seconds.') });
  await button('Save draft').click();
  await page.getByText('Hold the power button for ten seconds.').first().waitFor();
  await button('Publish').first().click();
  await page.locator('[role=dialog], [role=alertdialog]').getByRole('button', { name: /^Publish/ }).click();
  await page.getByText(/^Published\. Requesters can read/).first().waitFor();
  step('a Word document is converted by the real converter and published');

  await load('Library');
  const answers = await page.evaluate(async appVersion => {
    window.packageCheck.user = 'rita.requester@example.com';
    const module = new window.Library.HelpdeskModule(window.createContext(appVersion));
    const { items } = await module.getFieldOptions('department');
    const created = await module.createRequest({ title: 'From the chatbot', department: items[0].value });
    const mine = await module.getMyRequests();
    const answer = await module.getAIAnswer('How do I start my screen?');
    window.packageCheck.user = 'steve.stranger@example.com';
    const other = new window.Library.HelpdeskModule(window.createContext(appVersion));
    return { created, titles: mine.items.map(item => item.title), origin: answer.origin, isForeign: await other.ownsReference(created.referenceNumber) };
  }, version);
  assert.deepEqual([...answers.titles].sort(), ['From the chatbot', 'Screen stays black']);
  assert.equal(answers.origin, 'search');
  assert.equal(answers.isForeign, false);
  step('the chatbot library creates and lists tickets, and refuses a foreign one');

  // A page with the helpdesk and a chatbot: both start at the same moment, and either one can be faster.
  for (const slow of ['hd-app', 'hd-module', '']) {
    await page.evaluate(() => {
      window.openedPart?.onDispose();
      window.openedPart = undefined;
      Object.keys(window).filter(key => key.startsWith('webpackJsonp')).forEach(key => { delete window[key]; });
      window.packageCheck.user = 'olga.owner@example.com';
      window.location.hash = '#/supervisor/dashboard';
    });
    await load('WebPart');
    await load('Library');
    delayed = slow;
    const created = await page.evaluate(async appVersion => {
      const chatbot = async () => {
        const module = new window.Library.HelpdeskModule(window.createContext(appVersion));
        const { items } = await module.getFieldOptions('department');
        return module.createRequest({ title: 'While the page opens', department: items[0].value });
      };
      const [part, request] = await Promise.all([window.openWebPart(window.WebPart.default, appVersion), chatbot()]);
      window.openedPart = part;
      return request.referenceNumber;
    }, version);
    delayed = '';
    assert.match(created, /^HD-\d+$/);
    await page.locator('main h1').waitFor();
    assert.equal(await page.getByText(/Something went wrong|stopped working/).count(), 0, `the web part fails when ${slow || 'nothing'} is slow`);
  }
  step('web part and chatbot library start together, in both orders');

  assert.deepEqual(await page.evaluate(() => window.packageCheck.refused), [], 'requests to other addresses');
  assert.deepEqual(errors, []);
  const unused = assets.filter(name => name.endsWith('.js') && !loaded.has(name.slice(17))).map(name => name.slice(17));
  console.log(`${loaded.size} of ${assets.filter(name => name.endsWith('.js')).length} script files were loaded. Not loaded: ${unused.join(', ') || 'none'}`);
  console.log(`Scripts for setup and the first screen: ${Math.round(start / 1024)} KB before compression.`);
  if (process.argv[3]) {
    await signIn('olga.owner', '#/supervisor/dashboard');
    await page.locator('main h1').waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: process.argv[3] });
  }
  console.log(`Package ${Math.round(statSync(packageFile).size / 1024)} KB: no errors, no request outside SharePoint.`);
} catch (error) {
  if (process.argv[3]) { await browser.contexts()[0]?.pages()[0]?.screenshot({ path: process.argv[3], fullPage: true }); }
  console.error(error);
  console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

async function wordFile(text) {
  const zip = new (require('jszip'))();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}
