/**
 * Localisation. English is the source: each area defines its texts once in `src/loc/<area>.ts` with `defineStrings`.
 * A translation is a file in `src/loc/locales` that lists other texts for the same keys; it is loaded before the first
 * screen is shown. Read texts while rendering (`strings.title`), never into a constant at the top of a module.
 */
type StringTable = Record<string, string>;
const registry: Record<string, StringTable> = {};

export type LocaleTexts = Record<string, StringTable>;

export function defineStrings<T extends StringTable>(area: string, english: T): { readonly [K in keyof T]: string } {
  const table: StringTable = { ...english };
  registry[area] = table;
  return table as { readonly [K in keyof T]: string };
}

/** Replaces the English texts. Unknown areas and keys are ignored; missing keys stay English. */
export function applyLocale(texts: LocaleTexts): void {
  for (const area of Object.keys(texts)) {
    const table = registry[area];
    if (table) {
      for (const key of Object.keys(texts[area])) {
        if (key in table) {
          table[key] = texts[area][key];
        }
      }
    }
  }
}

/** For the localisation check. */
export function getRegisteredStrings(): Readonly<Record<string, Readonly<StringTable>>> {
  return registry;
}

/** `format('Ticket {0} of {1}', 3, 10)` */
export function format(text: string, ...values: (string | number)[]): string {
  return text.replace(/\{(\d+)\}/g, (match, index) => {
    const value = values[Number(index)];
    return value === undefined ? match : String(value);
  });
}

/** Picks the text for one or for several. `{0}` is the number. */
export function plural(count: number, one: string, other: string): string {
  return format(count === 1 ? one : other, count);
}
