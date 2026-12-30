/** SPFx string files are AMD modules; Jest needs CommonJS. */
module.exports = {
  process: source => ({ code: `const define = (_deps, factory) => { module.exports = factory(); };\n${source}` })
};
