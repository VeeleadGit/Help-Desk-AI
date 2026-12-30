import { applyLocale, type LocaleTexts } from '../define';

/** Add a language here, for example `'fr-fr': () => import('./fr-fr')`, and declare it in package-solution.json. */
const locales: Record<string, () => Promise<{ default: LocaleTexts }>> = {};

export async function loadLocale(cultureName: string): Promise<void> {
  const name = cultureName.toLowerCase();
  const loader = locales[name] ?? locales[Object.keys(locales).find(key => key.split('-')[0] === name.split('-')[0]) ?? ''];
  if (loader) {
    applyLocale((await loader()).default);
  }
}
