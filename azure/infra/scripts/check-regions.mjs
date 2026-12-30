// Compares regions.json with the current tables on Microsoft Learn. Changes nothing.
//   node scripts/check-regions.mjs
// Run it before each release and once a week in the pipeline. The region list of Functions is not published as a table:
//   az functionapp list-flexconsumption-locations --query "[].name" -o tsv

import { readFileSync } from 'node:fs';

const regions = JSON.parse(readFileSync(new URL('../regions.json', import.meta.url), 'utf8'));
const backend = JSON.parse(readFileSync(new URL('../backend.json', import.meta.url), 'utf8'));
const differences = [];

async function page(address) {
  const response = await fetch(`${address}?accept=text/markdown`);
  if (!response.ok) throw new Error(`${address}: HTTP ${response.status}`);
  return response.text();
}

const cells = (line) => line.split('|').slice(1, -1).map((cell) => cell.replace(/[*\u200b\u200c]/g, '').trim());

function compare(name, expected, found) {
  if (found.length === 0) throw new Error(`${name}: the table was not found. Has the page changed its layout?`);
  const lost = expected.filter((region) => !found.includes(region));
  const added = found.filter((region) => !expected.includes(region));
  if (lost.length > 0) differences.push(`${name}: no longer listed: ${lost.join(', ')}`);
  if (added.length > 0) console.log(`Note, ${name}: also listed now: ${added.join(', ')}`);
}

/** Regions of one model version in one section of the page. */
function modelRegions(text, start, end, model, version) {
  const section = text.slice(text.indexOf(`\n## ${start}`), text.indexOf(`\n## ${end}`));
  const found = [];
  let header = [];
  for (const line of section.split('\n')) {
    if (/^#### (Availability for other|Flex)/.test(line)) break;
    if (!line.startsWith('|')) continue;
    const row = cells(line);
    if (row[0] === 'Model') header = row;
    else if (row[0] === model && row[1] === version) header.forEach((region, index) => row[index] === '✅' && found.push(region));
  }
  return found;
}

const models = await page(regions.sources.models);
const found = (start, end, model) => modelRegions(models, start, end, model, backend.chatModels[model]);
for (const [model, areas] of Object.entries(regions.chatModels)) {
  compare(`${model}, Data Zone`, Object.values(areas.dataZone).flat(), found('Data Zone Standard', 'Standard/Regional', model));
  compare(`${model}, Global`, areas.global, found('Global Standard', 'Data Zone Standard', model));
}

if (differences.length > 0) {
  console.error(differences.join('\n'));
  process.exit(1);
}
console.log('regions.json agrees with Microsoft Learn.');
