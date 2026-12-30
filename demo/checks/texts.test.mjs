import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSource, findSentences, findUnusedTexts, ownerOf } from './texts.mjs';

const kinds = (code) => checkSource('features/agent/X.tsx', code).map((item) => `${item.kind}:${item.line}`);

test('finds text that is written in the code', () => {
  assert.deepEqual(kinds('const a = <p>Hello</p>;'), ['text:1']);
  assert.deepEqual(kinds('const a = <p title="Hello">{b ? "Yes" : strings.no}</p>;'), ['text:1', 'text:1']);
  assert.deepEqual(kinds('const a = <Page title={`Ticket ${id}`} />;'), ['text:1']);
  assert.deepEqual(kinds('confirm({ title: "Delete" });'), ['text:1']);
});
test('accepts texts from the localisation files, class names, icons and signs', () => {
  assert.deepEqual(kinds('const a = <p className="x" title={strings.a}>{strings.b} - {`${a}, ${b}`} <Icon iconName="Add" /></p>;'), []);
  assert.deepEqual(kinds('const a = <p>{isOpen && <b>{strings.b}</b>}</p>;'), []);
});
test('finds controls without a name', () => {
  assert.deepEqual(kinds('const a = <IconButton onClick={b} />;'), ['name:1']);
  assert.deepEqual(kinds('const a = <><img src={b} /><input value={b} /><button onClick={b}><i /></button><div onClick={b} /></>;'), ['name:1', 'name:1', 'name:1', 'name:1']);
  assert.deepEqual(kinds('const a = <><img src={b} alt="" /><label>{strings.b}<input /></label><IconButton ariaLabel={strings.c} /></>;'), []);
});
test('finds unused texts, but not those with a composed key', () => {
  const files = [{ file: 'loc/agent.ts', code: "defineStrings('agent', { a: 'A', status_New: 'New', old: 'Old' })" }, { file: 'x.tsx', code: 'agentStrings.a; agentStrings[`status_${s}`]' }];
  assert.deepEqual(findUnusedTexts(files).map((item) => item.detail), ['old']);
});
test('names the owner of a file', () => {
  assert.deepEqual(['features/agent/A.tsx', 'features/setup/A.tsx', 'ai/a.ts', 'components/A.tsx'].map(ownerOf), ['fe1', 'spfx', 'ai', 'tl']);
});
test('finds sentences that a service stores, but not messages for support', () => {
  const code = "const a = `Merged into ${b}. Reason: ${c}`; logProblem('Save the last role now.', e); new AppError('x', 'The row was not found.'); const d = 'Resolved';";
  assert.deepEqual(findSentences('rules/audit.ts', code).length, 1);
});
