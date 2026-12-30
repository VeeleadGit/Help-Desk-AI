/** Writes the column tables of app/docs/SCHEMA.md from schema.mjs. The text around the tables is edited by hand. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FOLDER } from '../load.mjs';
import { SCHEMA } from '../schema.mjs';

export const DOCUMENT = join(DATA_FOLDER, '..', '..', 'app', 'docs', 'SCHEMA.md');
const START = '<!-- tables: start (generated, do not edit) -->';
const END = '<!-- tables: end -->';
const TYPES = { text: 'Single line of text', note: 'Multiple lines, plain', richnote: 'Multiple lines, rich text', choice: 'Choice', number: 'Number', boolean: 'Yes/No', datetime: 'Date and time', user: 'Person', lookup: 'Lookup', lookupmulti: 'Lookup, several values' };
const EVIDENCE = { C: 'Confirmed', I: 'Inferred', N: 'New' };

function describe(column) {
  if (column.list) return `${TYPES[column.type]} to \`${column.list}\``;
  if (!column.choices) return TYPES[column.type] + (column.max && column.type !== 'text' ? `, at most ${column.max.toLocaleString('en-US')} characters` : '');
  return column.choices.length > 9 ? `Choice (values in section 4)` : `Choice: ${column.choices.join(', ')}`;
}

export function renderTables() {
  const lines = [START];
  for (const [name, list] of Object.entries(SCHEMA)) {
    if (name === 'HD_KnowledgeArchive') continue;
    const title = name === 'HD_KnowledgeDocuments' ? '`HD_KnowledgeDocuments` and `HD_KnowledgeArchive` (libraries, same columns)' : `\`${name}\``;
    lines.push('', `**${title}** (${list.evidence === 'new' ? 'new list' : list.evidence})`, '', '| Columns | Type | Settings | Name is | Type is |', '|---|---|---|---|---|');
    // Columns that differ only in their name share one row.
    const rows = new Map();
    for (const column of list.columns) {
      const settings = [column.isRequired && 'required', column.isIndexed && 'indexed'].filter(Boolean).join(', ');
      const key = `${describe(column)} | ${settings} | ${EVIDENCE[column.nameEvidence]} | ${EVIDENCE[column.typeEvidence]} |`;
      rows.set(key, [...(rows.get(key) ?? []), `\`${column.name}\``]);
    }
    for (const [key, names] of rows) lines.push(`| ${names.join(', ')} | ${key}`);
  }
  return [...lines, '', END].join('\n');
}

export function applyTables(text) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < start) throw new Error('SCHEMA.md has no table markers.');
  return text.slice(0, start) + renderTables() + text.slice(end + END.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(DOCUMENT, applyTables(readFileSync(DOCUMENT, 'utf8')));
  console.log('SCHEMA.md is up to date.');
}
