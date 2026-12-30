import type { IMemorySeed } from '../../app/src/data/memory';
import aiFixtures from '../data/ai/fixtures.json';
import groups from '../data/groups.json';
import { shiftDates, weeksUntil } from '../data/shift.mjs';
import site from '../data/site.json';
import { type ISampleData, toMemorySeed } from '../data/to-seed';
import users from '../data/users.json';

interface IContext {
  keys: () => string[];
  (key: string): unknown;
}
const lists = require.context('../data/lists', false, /\.json$/) as unknown as IContext;
const files = require.context('../data/files', true, /\.(docx|txt|log|csv)$/) as unknown as IContext;
const documents = require.context('../data/files/knowledge?html', false, /\.docx$/) as unknown as IContext;

/** One question of the AI samples with the answer of the backend. */
export interface IFixture {
  id: string;
  path: string;
  request: { question?: string } | null;
  response: { status: number; body: Record<string, unknown> | null };
}

const isRow = (value: unknown): value is Record<string, unknown>[] => Array.isArray(value);
const allLists = Object.fromEntries(lists.keys().map(key => [key.replace(/^\.\/|\.json$/g, ''), lists(key)])) as ISampleData['lists'];

/** The weeks between the day of the sample and today, so that tickets do not look old. */
const weeks = weeksUntil(site.referenceNow, Date.now());
export const startTime = Date.parse(shiftDates(site.referenceNow, weeks) as string);
export const siteOrigin = new URL(site.url).origin;
export const fixtures = shiftDates(aiFixtures, weeks) as unknown as IFixture[];

export function createSeed(): IMemorySeed {
  if (!Object.values(allLists).every(isRow)) {
    throw new Error('A sample list is not an array.');
  }
  const documentHtml: Record<string, string> = {};
  documents.keys().forEach(key => {
    const name = key.replace(/^\.\//, '');
    documentHtml[`${new URL(site.url).pathname}/HD_KnowledgeDocuments/${name}`] = (documents(key) as { default: string }).default;
  });
  const seed = toMemorySeed({ site, users, groups, lists: shiftDates(allLists, weeks) as ISampleData['lists'], documentHtml });
  return seed;
}

/** Content of a sample file by the end of its address: name for tickets and articles, both with the folder number. */
export function findSampleFile(url: string): Blob | undefined {
  const parts = decodeURIComponent(new URL(url).pathname).split('/');
  const name = parts[parts.length - 1];
  const candidates = files.keys().filter(key => key.endsWith(`/${name}`));
  const key = candidates.find(item => item.split('/').slice(-2, -1)[0] === parts[parts.length - 2]) ?? candidates[0];
  if (!key) {
    return undefined;
  }
  const bytes = atob(String(files(key)).split(',')[1]);
  return new Blob([Uint8Array.from(bytes, letter => letter.charCodeAt(0))]);
}
