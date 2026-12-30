import { applyLocale, getRegisteredStrings, type LocaleTexts } from '../../app/src/loc';

/**
 * A made-up language: every text of the localisation files gets marks and accents and grows by about a third.
 * Text without marks is written directly in the code. Cut text shows where a longer language will not fit.
 * Placeholders ({0}), HTML tags and [placeholders in brackets] stay as they are.
 */
export const MARK_START = '⟦';
export const MARK_END = '⟧';
const ACCENTS: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', n: 'ñ', c: 'ç' };

export function toTestLanguage(text: string): string {
  if (!text.trim()) {
    return text;
  }
  const accented = text.replace(/(\{\d+\}|<[^>]+>|&[a-z]+;|\[[^\]]+\])|([aeiouAEIOUnc])/g, (_match, keep: string | undefined, letter: string) => keep ?? ACCENTS[letter]);
  return `${MARK_START}${accented}${'·'.repeat(Math.ceil(text.length * 0.3))}${MARK_END}`;
}

let english: LocaleTexts | undefined;

/** Switches between English and the test language. Areas that load later are not in the registry yet, so call it again before each start. */
export function applyLanguage(language: 'en' | 'test'): void {
  const current = getRegisteredStrings();
  if (!english) {
    english = JSON.parse(JSON.stringify(current)) as LocaleTexts;
  }
  const source = english;
  applyLocale(language === 'en' ? source : Object.fromEntries(Object.keys(source).map(area => [
    area, Object.fromEntries(Object.keys(source[area]).map(key => [key, toTestLanguage(source[area][key])]))
  ])));
}
