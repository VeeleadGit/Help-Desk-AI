/*
 * Refuses a package that still has placeholders: `npm run release-check`. Run it before a package goes to Partner Center.
 * It cannot check what needs people: rights, names, legal texts, tests in a tenant. See ../../release/BUILD-REPORT.md.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const product = json('src/product.json');
const { solution } = json('config/package-solution.json');
const problems = [];
const demand = (isFine, text) => { if (!isFine) { problems.push(text); } };

demand(!product.nameIsPlaceholder, 'src/product.json: the product name is a working name ("nameIsPlaceholder").');
demand(!/help/i.test(product.name), 'src/product.json: Microsoft\'s checklist asks to avoid "Help" in the name.');
Object.entries(product.publisher).forEach(([key, value]) =>
  demand(value && !/PLACEHOLDER|example\.(com|org)/i.test(value), `src/product.json: publisher.${key} is a placeholder.`));
demand(product.fillsWindow === false, 'src/product.json: "fillsWindow" must be false. Microsoft\'s checklist: a web part stays within its container.');
demand(solution.metadata.screenshotPaths.length > 0, 'config/package-solution.json: no screenshots yet.');
demand(solution.isDomainIsolated === false && solution.skipFeatureDeployment === true, 'config/package-solution.json: unexpected isolation or deployment setting.');

if (problems.length > 0) {
  console.error(`Not ready for the Marketplace, ${problems.length} points:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('No placeholder found.');
