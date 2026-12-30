/*
 * Copies names and publisher details from src/product.json, and the pictures of the web part, into the package and manifest files.
 * Values of `.env` come first and are written into src/product.json, see env.js.
 */
const fs = require('fs');
const path = require('path');
const { applyEnv } = require('./env');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const product = JSON.parse(read('src/product.json'));
const { version } = JSON.parse(read('package.json'));
const checkOnly = process.argv.includes('--check');
let changed = false;

function write(file, text) {
  if (!fs.existsSync(path.join(root, file)) || read(file) !== text) {
    changed = true;
    if (!checkOnly) {
      fs.writeFileSync(path.join(root, file), text);
    }
    console.log(`${checkOnly ? 'Out of date' : 'Updated'}: ${file}`);
  }
}

try {
  if (applyEnv(product, root).length > 0) {
    write('src/product.json', `${JSON.stringify(product, null, 2)}\n`);
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const packageFile = 'config/package-solution.json';
const config = JSON.parse(read(packageFile));
const solution = config.solution;
solution.name = product.name;
solution.version = `${version}.0`;
solution.developer = {
  name: product.publisher.name,
  websiteUrl: product.publisher.websiteUrl,
  privacyUrl: product.publisher.privacyUrl,
  termsOfUseUrl: product.publisher.termsOfUseUrl,
  mpnId: product.publisher.mpnId
};
solution.metadata.shortDescription = { default: product.shortDescription };
solution.metadata.longDescription = { default: product.longDescription };
solution.features[0].title = product.name;
solution.features[0].description = product.shortDescription;
solution.features[0].version = solution.version;
// The publisher's registration. When an administrator approves the request, Entra ID adds this application to the organization.
solution.webApiPermissionRequests[0] = {
  resource: product.apiName, scope: product.apiScope,
  ...(product.apiAppId && { appId: product.apiAppId, replyUrl: product.publisher.websiteUrl })
};
write(packageFile, `${JSON.stringify(config, null, 2)}\n`);

const manifestFile = 'src/webparts/helpdesk/HelpdeskWebPart.manifest.json';
const manifest = JSON.parse(read(manifestFile));
const picture = name => `data:image/png;base64,${fs.readFileSync(path.join(root, 'sharepoint/images', name)).toString('base64')}`;
const [entry] = manifest.preconfiguredEntries;
entry.title = { default: product.name };
entry.description = { default: product.shortDescription };
// The pictures travel inside the manifest, so that no other address is needed. Sizes: SPFx checklist for the marketplace.
entry.iconImageUrl = picture('web-part-64.png');
entry.fullPageAppIconImageUrl = picture('full-page-193x158.png');
delete entry.officeFabricIconFontName;
entry.properties.fillWindow = product.fillsWindow;
write(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

// Regions for the setup window. The reviewed list belongs to the Azure template.
const regionSource = path.join(root, '../azure/infra/regions.json');
if (fs.existsSync(regionSource)) {
  const regions = JSON.parse(fs.readFileSync(regionSource, 'utf8'));
  const model = regions.chatModels['gpt-6-luna'];
  const usable = list => list.filter(name => regions.functionRegions.includes(name)).map(name => ({ name, label: regions.names[name] }));
  const areas = { ...Object.fromEntries(Object.entries(model.dataZone).map(([zone, list]) => [zone, usable(list)])), global: usable(model.global) };
  write('src/ai/admin/regions.json', `${JSON.stringify(areas, null, 2)}\n`);
}

if (checkOnly && changed) {
  console.error('Run "npm run sync-product".');
  process.exit(1);
}
