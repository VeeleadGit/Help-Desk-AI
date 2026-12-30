/** Finds packages in the app folder, because the demo has none of its own. */
module.exports = require('node:module').createRequire(require('node:path').join(__dirname, '..', '..', 'app', 'package.json'));
