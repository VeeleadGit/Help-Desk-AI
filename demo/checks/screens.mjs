/**
 * Opens the built demo in Chromium as an employee, an agent, the site owner (who is a supervisor), without AI, before the setup and without access, walks through every screen it
 * can reach, opens every dialog and tab, and reports:
 *   text      visible or spoken text that is not in the localisation files (found with the test language), except audit entries, which are stored in English
 *   access    problems found by axe-core (WCAG 2.2 A and AA), in light, dark and high-contrast colours
 *   narrow    screens that scroll sideways at a width of 320 pixels
 *   error     errors in the browser console, or a screen that shows an unexpected error
 *
 * `node checks/screens.mjs [--role agent | without-ai | before-setup ...] [--path /tickets] [--quick] [--shots folder] [--dist folder]`. Exit code 1 when something was found.
 */
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findDemo, fromApp, launchBrowser, root } from './browser.mjs';
import { withoutAuditSentence } from './stored-texts.mjs';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const page = findDemo(option('--dist'));
const axeSource = readFileSync(createRequire(fromApp.resolve('jest-axe')).resolve('axe-core/axe.min.js'), 'utf8');

/** `only`: a state of the demo in which just these screens are different. */
const PEOPLE = [
  { name: 'requester', role: 'requester', id: 12 }, { name: 'agent', role: 'agent', id: 31 }, { name: 'supervisor', role: 'supervisor', id: 51 },
  { name: 'without-ai', role: 'supervisor', id: 51, search: '&ai=none', only: '/ai' }, { name: 'before-setup', role: 'supervisor', id: 51, search: '&site=empty', only: '' },
  { name: 'broken-network', role: 'requester', id: 12, search: '&network=failing', only: '' }, { name: 'no-access', role: 'requester', id: 61, only: '' }
];
/** Screens without a link on another screen, or with a special state. */
const EXTRA = {
  requester: ['/tickets/new', '/tickets/new?confirm=HD-66', '/tickets/9999', '/search?q=vpn', '/search?q=zzzz', '/notifications', '/nowhere'],
  agent: ['/tickets', '/tickets/new', '/tickets/9999', '/knowledge-management/new', '/search?q=vpn', '/notifications', '/reports'],
  supervisor: ['/tickets', '/performance', '/due-dates', '/analytics', '/reports', '/audit', '/configuration', '/ai', '/setup', '/knowledge-management', '/knowledge-management/new', '/notifications']
};
/** Tickets in every state, so that all commands and notices appear. */
const TICKETS = sampleTickets();
/** One address per kind of screen. A tab in the address is a screen of its own. */
const patternOf = (hash) => (hash.replace(/^#\/\w+/, '').replace(/\?.*/, '') + (/[?&]tab=\w+/.exec(hash)?.[0].replace('&', '?') ?? '')).replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/g, ':id');

function sampleTickets() {
  const rows = JSON.parse(readFileSync(join(root, 'data/lists/HD_Tickets.json'), 'utf8'));
  const oneEach = (list) => [...new Map(list.map((row) => [row.Status, row.Id])).values()];
  return { requester: oneEach(rows.filter((row) => row.AuthorId === 12)), agent: oneEach(rows), supervisor: oneEach(rows).slice(0, 3) };
}

/** Everything a person typed into the sample: allowed to appear without the marks of the test language. */
function sampleTexts() {
  const values = new Set();
  const add = (value) => {
    if (Array.isArray(value)) value.forEach(add);
    else if (value && typeof value === 'object') Object.values(value).forEach(add);
    else if (typeof value === 'string') {
      if (/^[[{]/.test(value)) { try { add(JSON.parse(value)); return; } catch { /* ordinary text */ } }
      const plain = value.replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ');
      plain.split('\n').forEach((line) => { if (line.trim()) values.add(line.replace(/\s+/g, ' ').trim().toLowerCase()); });
      // Pieces around the placeholders of a message text.
      if (/\[[A-Z]/.test(plain)) plain.split(/\[[^\]]+\]/).forEach((piece) => values.add(piece.replace(/[\s.?!:"]+$|^[\s"]+/g, '').toLowerCase()));
      if (/, /.test(value) && value.length < 200) value.split(', ').forEach((part) => values.add(part.trim().toLowerCase()));
    }
  };
  for (const folder of ['lists', '.', 'ai']) for (const file of readdirSync(join(root, 'data', folder)).filter((name) => name.endsWith('.json') && !name.startsWith('package'))) add(JSON.parse(readFileSync(join(root, 'data', folder, file), 'utf8')));
  return values;
}
const sample = sampleTexts();
const corpus = [...sample].join('\n');
/** Words of people, categories and files, which also appear alone or in another order. */
const readRows = (path) => JSON.parse(readFileSync(join(root, 'data', path), 'utf8'));
const nameWords = new Set([...readRows('users.json').flatMap((row) => [row.Title, row.EMail]), ...readRows('lists/HD_Categories.json').map((row) => row.CategoryName),
  ...readRows('lists/HD_SubCategories.json').map((row) => row.SubCategoryName),
  // The two letters shown in place of a photo.
  ...readRows('users.json').map((row) => row.Title.split(' ').map((word) => word[0]).filter((_, index, all) => index === 0 || index === all.length - 1).join(''))].flatMap((text) => text.toLowerCase().split(/[ ,/&]+/)));
const product = JSON.parse(readFileSync(join(root, '..', 'app', 'src', 'product.json'), 'utf8'));
/** Names, placeholders and units that are the same in every language, and dates, which the browser translates. */
const NEUTRAL = new RegExp([product.name, product.apiName, 'Helpdesk\\.Use', '\\(UTC\\) Coordinated Universal Time', '\\[?(Ticket ID|Display Name|(Old|New) Status|(Agent|Author|Approver) Name|KB ID|KB Article Title)\\]?', 'rg-helpdesk-ai', 'westeurope', 'sample-(model|embedding)', 'HD-\\d+', 'HD_\\w+', 'KB-\\d+', '[\\w.-]+@[\\w.-]+', 'https?://\\S+', '\\b[0-9a-f]{8}-[0-9a-f-]{27}\\b',
  '\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\b', '\\b(Mon|Tues?|Wed(nes)?|Thu(rs)?|Fri|Sat(ur)?|Sun)(day)?\\b', '\\b(AM|PM|UTC|GMT|CSV|HTML|PDF|HR|IT|VPN)\\b'].join('|'), 'g');

/** What remains of a text without translated parts, sample data, dates and numbers. */
function untranslated(text) {
  const parts = text.replace(/⟦[^⟦⟧]*⟧/g, ' | ').replace(/⟦[^⟦⟧]*⟧/g, ' | ').replace(/\n/g, ' | ').replace(/\s+/g, ' ').trim().split(/ *\| */).filter((part) => part && !isSample(part));
  return parts.flatMap((part) => part.replace(NEUTRAL, ' ').split(/\s*[|·:]\s*|\s+[-/]\s+/)).map((part) => part.replace(/\s+/g, ' ').replace(/^[^\p{L}]+|[^\p{L}?.!)]+$/gu, '')).filter((part) => /\p{L}{2,}/u.test(part) && !isSample(part));
}
function isSample(part) {
  const text = part.toLowerCase().replace(/^hd-\d+[:,]?\s*/, '').replace(/(…|[.?!:])+$/, '').trim();
  return !text || sample.has(text) || sample.has(`${text}.`) || (text.includes(' ') && corpus.includes(text)) || text.split(/[ ,/&]+/).every((word) => nameWords.has(word));
}

/** Runs in the browser: texts that are seen or read aloud, outside the demo bar. */
function collectTexts() {
  const found = [];
  const isSkipped = (element) => element.closest('[aria-label="Demo controls"], noscript, script, style, [data-user-text]');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const element = walker.currentNode.parentElement;
    if (element && !isSkipped(element) && element.checkVisibility()) found.push(walker.currentNode.textContent);
  }
  for (const element of document.querySelectorAll('[aria-label],[title],[placeholder],[alt],[aria-description],[aria-valuetext]')) {
    if (!isSkipped(element) && !element.getAttribute('aria-hidden')) for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'aria-description', 'aria-valuetext']) if (element.getAttribute(name)) found.push(element.getAttribute(name));
  }
  return [...new Set(found.map((text) => text.trim()).filter(Boolean))];
}
const collectButtons = () => [...document.querySelectorAll('#demo button, .ms-Layer button')]
  .filter((element) => element.checkVisibility() && !element.disabled && element.getAttribute('aria-disabled') !== 'true' && !element.closest('[aria-label="Demo controls"]'))
  .map((element, index) => { element.setAttribute('data-check', String(index)); return { index, name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 60), inRow: !!element.closest('tbody tr:not(:first-child), li:not(:first-child)') }; });

const problems = new Map();
function report(kind, where, detail) {
  const key = `${kind}|${detail.replace(/Element has insufficient.*?expected[^<]*/i, '').replace(/#\/\w+/g, '#').replace(/\d+/g, '#')}`;
  if (!problems.has(key)) problems.set(key, { kind, detail, where: new Set() });
  problems.get(key).where.add(where);
}

async function checkState(tab, where, language, role) {
  if (language === 'test') {
    for (const text of await tab.evaluate(collectTexts)) for (const rest of untranslated(withoutAuditSentence(text, role))) report('text', where, `"${rest.slice(0, 90)}"`);
    return;
  }
  if (!await tab.evaluate(() => typeof window.axe === 'object')) await tab.evaluate(axeSource);
  const found = await tab.evaluate(() => {
    // Text in the colour of its background is not a violation for axe-core, only "to be reviewed".
    const sameColour = (rules) => rules.filter(({ id }) => id === 'color-contrast').map((rule) => ({ ...rule, nodes: rule.nodes.filter(({ any }) => any[0]?.data?.messageKey === 'equalRatio') })).filter(({ nodes }) => nodes.length);
    return window.axe.run({ exclude: [['[aria-label="Demo controls"]']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations', 'incomplete'], preload: false })
    .then((result) => [...result.violations, ...sameColour(result.incomplete)].map(({ id, help, nodes }) => ({ id, help, html: nodes[0].html.replace(/\s+/g, ' ').slice(0, 200), count: nodes.length, summary: [...nodes[0].any, ...nodes[0].all, ...nodes[0].none][0]?.message ?? '' })));
  });
  found.forEach(({ id, help, html, count, summary }) => report('access', `${where} (${count})`, `${id}: ${help}. ${summary} ${html}`));
}

async function settle(tab) {
  await tab.waitForTimeout(120);
  await tab.waitForFunction(() => !document.querySelector('[data-loading], .ms-Spinner'), undefined, { timeout: 8000 }).catch(() => report('error', tab.url().replace(/.*#/, '#'), 'Still loading after 8 seconds'));
  await tab.waitForTimeout(80);
}

async function open(tab, search, hash) {
  await tab.goto('about:blank');
  await tab.goto(`${pathToFileURL(page)}${search}${hash}`);
  await settle(tab);
}

async function visit(tab, person, hash, language, shots) {
  const search = `?person=${person.id}${person.search ?? ''}${language === 'test' ? '&language=test' : ''}${['dark', 'contrast'].includes(language) ? `&theme=${language}` : ''}`;
  const where = `${person.name}${patternOf(hash)}`;
  await open(tab, search, hash);
  await checkState(tab, where, language, person.role);
  if (shots && language === 'en') await tab.screenshot({ path: join(shots, `${hash.replace(/[^a-z0-9]+/gi, '-').slice(1)}.png`), fullPage: true });
  if (language === 'en') {
    await tab.setViewportSize({ width: 320, height: 800 });
    await tab.waitForTimeout(100);
    const extra = await tab.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
    if (extra > 0) report('narrow', where, `The page is ${extra} pixels too wide`);
    await tab.setViewportSize({ width: 1280, height: 900 });
  }
  const links = await tab.evaluate(() => [...document.querySelectorAll('a[href*="#/"]')].map((link) => link.getAttribute('href').replace(/^[^#]*/, '')));
  if (args.includes('--quick') || ['dark', 'contrast'].includes(language)) return links;
  for (const button of (await tab.evaluate(collectButtons)).filter((item) => !item.inRow).slice(0, 40)) {
    const target = tab.locator(`[data-check="${button.index}"]`);
    if (!await target.count()) { await open(tab, search, hash); await tab.evaluate(collectButtons); }
    const before = tab.url();
    if (!await target.click({ timeout: 1500 }).then(() => true, () => false)) { await tab.keyboard.press('Escape'); continue; }
    await settle(tab);
    if (tab.url() === before) await checkState(tab, `${where} > ${button.name.replace(/[⟦⟧·]/g, '')}`, language, person.role);
    links.push(...await tab.evaluate(() => [location.hash]));
    const isOpen = await tab.evaluate(() => !!document.querySelector('[role=dialog], [role=alertdialog], [role=menu], [role=listbox], .ms-Layer'));
    if (tab.url() !== before || isOpen) { await open(tab, search, hash); await tab.evaluate(collectButtons); }
  }
  return links;
}

const shots = option('--shots');
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launchBrowser();
let count = 0;
await Promise.all(PEOPLE.filter(({ name }) => !option('--role') || option('--role') === name).flatMap((person) => ['en', 'test', 'dark', 'contrast'].map(async (language) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: false });
  const tab = await context.newPage();
  const where = () => `${person.name}${patternOf(tab.url().replace(/^[^#]*/, ''))}`;
  tab.on('console', (message) => { if (['error', 'warning'].includes(message.type())) report('error', where(), message.text().slice(0, 300)); });
  tab.on('pageerror', (error) => report('error', where(), String(error.message).slice(0, 300)));
  tab.on('dialog', (dialog) => {
    // Asked when unsaved input would be lost: correct, and the check goes on.
    if (dialog.type() === 'beforeunload') { dialog.accept().catch(() => undefined); return; }
    report('error', where(), `The browser's own dialog appeared: ${dialog.message()}`); dialog.dismiss().catch(() => undefined);
  });
  const wanted = person.only ?? option('--path');
  const seen = new Set();
  const queue = wanted !== undefined ? [wanted] : ['', ...EXTRA[person.role], ...TICKETS[person.role].map((id) => `/tickets/${id}`)];
  const todo = queue.map((path) => (path === '' ? '' : `#/${person.role}${path}`));
  while (todo.length) {
    const hash = todo.shift();
    const links = await visit(tab, person, hash, language, shots).catch((error) => { report('error', `${person.role} ${hash}`, `The check stopped: ${error.message.slice(0, 200)}`); return []; });
    seen.add(patternOf(hash));
    count += 1;
    for (const link of links) if (link.startsWith(`#/${person.role}/`) && (wanted === undefined || (wanted && patternOf(link).startsWith(wanted))) && !seen.has(patternOf(link)) && !todo.some((item) => patternOf(item) === patternOf(link))) todo.push(link);
  }
  await context.close();
})));
await browser.close();

for (const kind of ['error', 'text', 'access', 'narrow']) {
  const list = [...problems.values()].filter((item) => item.kind === kind);
  if (list.length) console.log(`\n## ${kind} (${list.length})`);
  list.forEach(({ detail, where }) => console.log(`- ${detail}\n    ${[...where].slice(0, 5).join('; ')}${where.size > 5 ? ` and ${where.size - 5} more` : ''}`));
}
console.log(`\n${count} screen visits, ${problems.size} different problems.`);
process.exitCode = problems.size ? 1 : 0;
