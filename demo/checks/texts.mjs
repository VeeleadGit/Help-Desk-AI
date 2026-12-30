/**
 * Reads the source of the app and reports text that cannot be translated, controls without a name and unused texts.
 * `node checks/texts.mjs [folder below app/src] [--unused] [--sentences]`.
 * Exit code 1 when a problem was found. Unused texts, and sentences that services store in English, are only counted; the options list them.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app');
const ts = createRequire(join(APP, 'package.json'))('typescript');
const SOURCE = join(APP, 'src');

/** Same table as app/OWNERSHIP.md; the first match counts. */
const OWNERS = [
  [/^features\/(requester|knowledgeReader)\//, 'jr'], [/^features\/(ticketDetail|agent)\//, 'fe1'], [/^features\/supervisor\//, 'fe2'],
  [/^(ai|features\/(assistant|aiAdmin))\//, 'ai'], [/^(rules|data\/sharepoint|provisioning|libraries|features\/(configuration|setup))\//, 'spfx'], [/./, 'tl']
];
export const ownerOf = (file) => OWNERS.find(([pattern]) => pattern.test(file))[1];

/** Properties and attributes whose text a person reads or hears. */
const TEXT_NAMES = new Set(['title', 'label', 'text', 'subtitle', 'placeholder', 'hint', 'description', 'subText', 'caption', 'message', 'alt', 'ariaLabel', 'aria-label', 'aria-description',
  'aria-roledescription', 'aria-valuetext', 'errorMessage', 'confirmText', 'cancelText', 'closeButtonAriaLabel', 'success', 'onText', 'offText', 'header', 'headerText', 'empty', 'tooltip']);
/** Clickable HTML elements bring their own role and keyboard support. */
const CLICKABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'label', 'summary', 'option', 'details']);
const ICON_BUTTONS = new Set(['IconButton']);

const hasWord = (text) => /\p{L}{2,}/u.test(text.replace(/&\w+;/g, ''));

/** Texts written directly in an expression: 'x', `x ${y}`, a ? 'x' : 'y', a && 'x', a ?? 'x', 'x' + y. */
function literalsIn(node, found = []) {
  if (!node) return found;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) { if (hasWord(node.text)) found.push(node); }
  else if (ts.isTemplateExpression(node)) { if ([node.head, ...node.templateSpans.map((span) => span.literal)].some((part) => hasWord(part.text))) found.push(node); }
  else if (ts.isConditionalExpression(node)) { literalsIn(node.whenTrue, found); literalsIn(node.whenFalse, found); }
  else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(node.operatorToken.kind)) {
    if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) literalsIn(node.left, found);
    literalsIn(node.right, found);
  } else if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node) || ts.isAsExpression(node)) literalsIn(node.expression, found);
  return found;
}

export function checkSource(file, code) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const problems = [];
  const report = (node, kind, detail) => problems.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind, detail: detail.replace(/\s+/g, ' ').trim().slice(0, 100) });
  const attribute = (element, name) => element.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name);
  const hasSpread = (element) => element.attributes.properties.some(ts.isJsxSpreadAttribute);
  const isInside = (node, tag) => { for (let parent = node.parent; parent; parent = parent.parent) if (ts.isJsxElement(parent) && parent.openingElement.tagName.getText() === tag) return true; return false; };

  const visit = (node) => {
    if (ts.isJsxText(node) && hasWord(node.text)) report(node, 'text', node.text);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) literalsIn(node.expression).forEach((item) => report(item, 'text', item.getText()));
    if (ts.isJsxAttribute(node) && TEXT_NAMES.has(node.name.getText())) literalsIn(node.initializer).forEach((item) => report(item, 'text', `${node.name.getText()}=${item.getText()}`));
    if (file.endsWith('.tsx') && ts.isPropertyAssignment(node) && TEXT_NAMES.has(node.name.getText().replace(/['"]/g, ''))) literalsIn(node.initializer).forEach((item) => report(item, 'text', `${node.name.getText()}: ${item.getText()}`));
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^toLocale(Date|Time)?String$/.test(node.expression.name.text)) report(node, 'format', 'Use the format functions of src/components, which know the time zone of the site.');
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) checkElement(node);
    ts.forEachChild(node, visit);
  };

  function checkElement(node) {
    const tag = node.tagName.getText();
    if (hasSpread(node)) return;
    const isNamed = ['aria-label', 'ariaLabel', 'aria-labelledby', 'ariaLabelledBy'].some((name) => attribute(node, name));
    if (ICON_BUTTONS.has(tag) && !isNamed) report(node, 'name', `<${tag}> without ariaLabel`);
    if (tag === 'img' && !attribute(node, 'alt')) report(node, 'name', '<img> without alt');
    if (tag === 'iframe' && !attribute(node, 'title') && !isNamed) report(node, 'name', '<iframe> without title');
    const type = attribute(node, 'type')?.initializer?.getText();
    if (['input', 'select', 'textarea'].includes(tag) && !isNamed && !attribute(node, 'id') && type !== '"hidden"' && type !== "'hidden'" && !isInside(node, 'label')) report(node, 'name', `<${tag}> without label`);
    if (tag === 'button' && !isNamed && ts.isJsxElement(node.parent) && !node.parent.children.some((child) => (ts.isJsxText(child) && child.text.trim()) || ts.isJsxExpression(child)
      || (ts.isJsxElement(child)))) report(node, 'name', '<button> without text or aria-label');
    if (/^[a-z]/.test(tag) && !CLICKABLE.has(tag) && attribute(node, 'onClick') && !attribute(node, 'role')) report(node, 'name', `<${tag}> reacts to a click but not to the keyboard, and has no role`);
  }

  visit(source);
  return problems;
}

const listFiles = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(SOURCE, join(entry.parentPath, entry.name)).split(sep).join('/'));

/** Sentences outside the screens, such as audit entries and messages. They are stored in the lists or shown later, always in English. */
export function findSentences(file, code) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found = [];
  const isForSupport = (node) => { for (let parent = node.parent; parent && !ts.isBlock(parent); parent = parent.parent) if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && /Error$|^logProblem$|^console\./.test(parent.expression.getText())) return true; return false; };
  const visit = (node) => {
    const isText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node);
    if (isText && /^[`'"]\p{Lu}[^=;]*? (\S+ )?\S+.*[.:?]/u.test(node.getText()) && !ts.isImportDeclaration(node.parent) && !/ (eq|ne|lt) |^`Bearer /.test(node.getText()) && !isForSupport(node)) found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind: 'sentence', detail: node.getText().replace(/\s+/g, ' ').slice(0, 100) });
    else ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Keys of `defineStrings` that no source file names. Keys built from parts (`rule_${x}`) count as used by their beginning. */
export function findUnusedTexts(files) {
  const code = files.filter(({ file }) => !file.startsWith('loc/')).map(({ code: text }) => text).join('\n');
  const beginnings = [...code.matchAll(/`([a-zA-Z]+_?)\$\{/g)].map((match) => match[1]);
  const words = new Set(code.match(/[A-Za-z_][\w]*/g));
  const unused = [];
  for (const { file, code: text } of files.filter((item) => /^loc\/\w+\.ts$/.test(item.file) && item.code.includes('defineStrings('))) {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (ts.isPropertyAssignment(node)) {
        const key = node.name.getText().replace(/['"]/g, '');
        // Keys such as 'Not found' or "In Review" are looked up by a value.
        const isSpecial = !/^[a-z][A-Za-z0-9_]*$/.test(key);
        if (!isSpecial && !words.has(key) && !beginnings.some((beginning) => key.startsWith(beginning))) unused.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind: 'unused', detail: key });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return unused;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = listFiles(SOURCE).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|^testing\/|^types\/|\.d\.ts$|^ai\/contract\//.test(file)).map((file) => ({ file, code: readFileSync(join(SOURCE, file), 'utf8') }));
  const only = process.argv.slice(2).find((value) => !value.startsWith('--'))?.replace(/^.*app\/src\//, '');
  const isAsked = ({ file }) => !only || file.startsWith(only);
  const problems = all.filter(({ file }) => !file.startsWith('loc/')).filter(isAsked).flatMap(({ file, code }) => checkSource(file, code));
  const unused = findUnusedTexts(all).filter(isAsked);
  const sentences = all.filter(({ file }) => !/^loc\/|\/fake\/|\/testing\/|testData/.test(file) && file.endsWith('.ts')).filter(isAsked).flatMap(({ file, code }) => findSentences(file, code));
  const print = (list) => list.forEach(({ file, line, kind, detail }) => console.log(`[${ownerOf(file.startsWith('loc/') ? `${{ requester: 'features/requester', knowledgeReader: 'features/requester', agent: 'features/agent', ticketDetail: 'features/agent', supervisor: 'features/supervisor', ai: 'ai', assistant: 'ai', aiAdmin: 'ai', configuration: 'rules', setup: 'rules' }[file.slice(4, -3)] ?? 'shell'}/` : file)}] ${kind}  app/src/${file}:${line}  ${detail}`));
  print(problems);
  if (process.argv.includes('--unused')) print(unused);
  if (process.argv.includes('--sentences')) print(sentences);
  console.log(`${all.length} files read. Found: ${problems.length} problems, ${unused.length} unused texts, ${sentences.length} sentences outside screens and text files.`);
  process.exitCode = problems.length ? 1 : 0;
}
