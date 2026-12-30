/** Shared settings of the demo build. All packages come from ../app/node_modules. */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const app = join(root, '..', 'app');
export const modules = join(app, 'node_modules');
if (!existsSync(modules)) {
  console.error('Packages are missing. Run "npm ci" in the app folder first.');
  process.exit(1);
}
const require = createRequire(join(app, 'package.json'));
const webpack = require('webpack');
const { version } = require(join(app, 'package.json'));
const loader = (name) => join(root, 'tools', name);

/** The build of the demo, for `build.mjs` and `dev.mjs`. Without the bar only the product is on the page. */
export const createConfig = (out, { isPartial = false, hasBar = true } = {}) => ({
  mode: 'production',
  target: ['web', 'es2020'],
  context: root,
  entry: './src/main.tsx',
  output: { path: out, filename: 'demo.js', chunkFilename: '[name].js', cssFilename: 'demo.css', cssChunkFilename: '[name].css', publicPath: 'auto' },
  devtool: false,
  performance: { hints: false },
  experiments: { css: true },
  resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js'], modules: [modules] },
  module: {
    // Custom properties such as --hd-bg are set from code, so their names must stay.
    parser: { 'css/module': { namedExports: false, dashedIdents: false } },
    generator: { 'css/module': { localIdentName: '[local]-[hash]' } },
    rules: [
      { test: /\.tsx?$/, exclude: /node_modules/, use: loader('ts-loader.cjs') },
      { test: /\.module\.scss$/, type: 'css/module', use: loader('scss-loader.cjs') },
      { test: /\.docx$/, resourceQuery: /html/, use: loader('docx-html-loader.cjs') },
      { test: /\.(docx|txt|log|csv)$/, resourceQuery: { not: [/html/] }, type: 'asset/inline', generator: { dataUrl: (content) => `data:application/octet-stream;base64,${content.toString('base64')}` } },
      { test: /\.(png|svg|jpg)$/, type: 'asset/inline' },
      // Fluent UI's ES modules leave out file extensions.
      { test: /\.m?js$/, resolve: { fullySpecified: false } }
    ]
  },
  optimization: { moduleIds: 'named', chunkIds: 'named', emitOnErrors: isPartial },
  plugins: [
    // Before Fluent UI loads: no fonts from a Microsoft server, the demo works offline.
    new webpack.BannerPlugin({ banner: "window.FabricConfig = { fontBaseUrl: '' };", raw: true, entryOnly: true, test: /\.js$/ }),
    new webpack.DefinePlugin({ DEMO_APP_VERSION: JSON.stringify(version), DEMO_HAS_BAR: JSON.stringify(hasBar) })
  ]
});
