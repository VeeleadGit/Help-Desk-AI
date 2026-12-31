import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

describe('Class names of the style files', () => {
  // The SharePoint build replaces the name `columns` with `column-count`, so an element with it gets no class. The local demo does not.
  it('do not use a name that the build replaces', () => {
    const files = (readdirSync(__dirname, { recursive: true }) as string[]).filter(file => file.endsWith('.module.scss'));
    expect(files.length).toBeGreaterThan(5);
    expect(files.filter(file => /\.columns\b/.test(readFileSync(join(__dirname, file), 'utf8')))).toEqual([]);
  });
});
