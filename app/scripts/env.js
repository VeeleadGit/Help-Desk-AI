/*
 * Reads the values of one publisher or one test installation from `app/.env` (never in source control; pattern: `.env.example`).
 * Variables of the build server win over the file. sync-product.js copies them into src/product.json.
 *
 * Everything here ends up in the browser of every user, so only public values are accepted. A secret stops the build.
 */
const fs = require('fs');
const path = require('path');

const PREFIX = 'HELPDESK_';
const https = value => { if (!/^https:\/\/[^\s"'<>]+$/.test(value)) { throw new Error('must be an https address'); } return value; };
const text = value => value;
const guid = value => { if (!/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) { throw new Error('must be an application ID'); } return value.toLowerCase(); };
const flag = value => { if (!/^(true|false)$/.test(value)) { throw new Error('must be true or false'); } return value === 'true'; };
/** The public half of the signing key, as one line of JSON. */
const publicKey = value => {
  let key;
  try { key = JSON.parse(value); } catch { throw new Error('must be the public key as JSON'); }
  if (key.d !== undefined) { throw new Error('contains the PRIVATE key. Use the public one, and create a new key pair if this file was shared'); }
  if (key.kty !== 'EC' || key.crv !== 'P-256' || !key.x || !key.y) { throw new Error('must be a public key of the kind EC P-256'); }
  return { kty: key.kty, crv: key.crv, x: key.x, y: key.y };
};

/** Name of the variable -> how it is checked, and where it goes. */
const VARIABLES = {
  PRODUCT_NAME: [text, (product, value) => { product.name = value; product.nameIsPlaceholder = false; }],
  PUBLISHER_NAME: [text, (product, value) => { product.publisher.name = value; }],
  WEBSITE_URL: [https, (product, value) => { product.publisher.websiteUrl = value; }],
  PRIVACY_URL: [https, (product, value) => { product.publisher.privacyUrl = value; }],
  TERMS_URL: [https, (product, value) => { product.publisher.termsOfUseUrl = value; }],
  SUPPORT_URL: [https, (product, value) => { product.publisher.supportUrl = value; }],
  PARTNER_ID: [text, (product, value) => { product.publisher.mpnId = value; }],
  API_NAME: [text, (product, value) => { product.apiName = value; }],
  API_APP_ID: [guid, (product, value) => { product.apiAppId = value; }],
  RELEASE_BASE_URL: [https, (product, value) => { product.releaseBaseUrl = value; }],
  RELEASE_PUBLIC_KEY: [publicKey, (product, value) => { product.releasePublicKeyJwk = value; }],
  COST_ESTIMATE_URL: [https, (product, value) => { product.costEstimateUrl = value; }],
  FILLS_WINDOW: [flag, (product, value) => { product.fillsWindow = value; }]
};

/** `NAME=value` per line. `#` starts a comment line; quotes around a value are removed. */
function parse(content) {
  const found = {};
  content.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.trim().startsWith('#')) { return; }
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) { throw new Error(`.env, line ${index + 1}: write NAME=value.`); }
    found[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  });
  return found;
}

/** Changes `product` and returns the names of the variables that were used. Values are never printed. */
function applyEnv(product, root, environment = process.env) {
  const file = path.join(root, '.env');
  const own = fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8')) : {};
  const values = { ...own };
  Object.keys(environment).filter(name => name.startsWith(PREFIX) && VARIABLES[name.slice(PREFIX.length)]).forEach(name => { values[name] = environment[name]; });
  return Object.keys(values).filter(name => values[name] !== '').map(name => {
    const entry = name.startsWith(PREFIX) ? VARIABLES[name.slice(PREFIX.length)] : undefined;
    if (!entry) {
      throw new Error(`.env: ${name} is not known. Only the public values of .env.example may stand here: the app runs in the browser, so a password or key would be readable for everybody.`);
    }
    try {
      entry[1](product, entry[0](values[name]));
    } catch (error) {
      throw new Error(`.env: ${name} ${error.message}.`);
    }
    return name;
  });
}

module.exports = { applyEnv, parse, names: Object.keys(VARIABLES).map(name => PREFIX + name) };
