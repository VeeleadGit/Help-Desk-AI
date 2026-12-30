/** Turns TypeScript into JavaScript without checking types: a colleague's unfinished file must not stop the demo. */
const ts = require('./app-require.cjs')('typescript');

module.exports = function tsLoader(source) {
  const { outputText } = ts.transpileModule(source, {
    fileName: this.resourcePath,
    compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React, esModuleInterop: true, isolatedModules: true, experimentalDecorators: true }
  });
  return outputText;
};
