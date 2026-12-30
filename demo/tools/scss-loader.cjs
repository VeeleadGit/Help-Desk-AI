/** Compiles the app's SCSS modules with the same compiler version as the SPFx build. */
const { pathToFileURL } = require('node:url');
const sass = require('./app-require.cjs')('sass-embedded');

module.exports = function scssLoader() {
  const done = this.async();
  sass.compileAsync(this.resourcePath, { style: 'compressed', url: pathToFileURL(this.resourcePath) }).then(result => {
    result.loadedUrls.filter(url => url.protocol === 'file:').forEach(url => this.addDependency(decodeURIComponent(url.pathname)));
    done(null, result.css);
  }, done);
};
