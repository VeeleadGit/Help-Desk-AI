/** Text of a Word article, converted with the same package that the product uses in the browser. */
const mammoth = require('./app-require.cjs')('mammoth');

module.exports = function docxHtmlLoader(content) {
  const done = this.async();
  mammoth.convertToHtml({ buffer: content }).then(result => done(null, `export default ${JSON.stringify(result.value)};`), done);
};
module.exports.raw = true;
