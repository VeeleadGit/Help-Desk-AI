/** Choices of the demo bar. They are part of the address, so a link or a test can open an exact state. */
export type ThemeName = 'light' | 'dark' | 'contrast';
export interface IDemoOptions {
  personId: number;
  theme: ThemeName;
  language: 'en' | 'test';
  site: 'ready' | 'empty';
  ai: 'connected' | 'none';
  network: 'normal' | 'slow' | 'failing';
}

export const DEFAULTS: IDemoOptions = { personId: 12, theme: 'light', language: 'en', site: 'ready', ai: 'connected', network: 'normal' };

const CHOICES: { [K in keyof IDemoOptions]?: readonly string[] } = {
  theme: ['light', 'dark', 'contrast'], language: ['en', 'test'], site: ['ready', 'empty'], ai: ['connected', 'none'], network: ['normal', 'slow', 'failing']
};

export function readOptions(search: string, personIds: number[]): IDemoOptions {
  const params = new URLSearchParams(search);
  const options: IDemoOptions = { ...DEFAULTS };
  const personId = Number(params.get('person'));
  if (personIds.includes(personId)) {
    options.personId = personId;
  }
  (Object.keys(CHOICES) as (keyof IDemoOptions)[]).forEach(key => {
    const value = params.get(key);
    if (value !== null && CHOICES[key]?.includes(value)) {
      Object.assign(options, { [key]: value });
    }
  });
  return options;
}

export function writeOptions(options: IDemoOptions): string {
  const params = new URLSearchParams();
  (Object.keys(DEFAULTS) as (keyof IDemoOptions)[]).forEach(key => {
    if (options[key] !== DEFAULTS[key]) {
      params.set(key === 'personId' ? 'person' : key, String(options[key]));
    }
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}
