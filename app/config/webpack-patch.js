/**
 * The web part and the library component are two bundles of one build. On a page they share one list of loaded modules, and a
 * module has the same number in both. By default webpack shortens the names of exports for each bundle on its own, so the
 * same number can stand for different code, and whichever file arrives last breaks the other part.
 * With `global` every module is built once for both. `scripts/check-package.mjs` fails when two versions of a module exist.
 */
module.exports = configuration => {
  const configurations = Array.isArray(configuration) ? configuration : [configuration];
  configurations.forEach(item => { item.optimization = { ...item.optimization, usedExports: 'global' }; });
  return configuration;
};
