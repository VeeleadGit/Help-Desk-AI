const spfxProfile = require('@microsoft/eslint-config-spfx/lib/flat-profiles/react');

/** Which folder may use which (design/01-solution-architecture.md, section 13). Types may cross these borders. */
const SHAREPOINT = ['@pnp/*', '@microsoft/sp-http', '@microsoft/sp-webpart-base'];
const FAKES = ['**/testing/**', '**/testing', '**/fake/**', '**/data/memory', '**/data/memory/**'];
const BUTTONS = {
  group: ['@fluentui/react'], importNames: ['PrimaryButton', 'DefaultButton', 'IconButton'],
  message: 'Use the buttons of src/components: they keep the keyboard focus while they are switched off.'
};
const border = (files, forbidden, message, ignores = []) => ({
  files,
  ignores: ['**/*.test.ts', '**/*.test.tsx', '**/testData.ts', 'src/testing/**', '**/testing/**', '**/fake/**', 'src/data/memory/**', ...ignores],
  rules: {
    '@typescript-eslint/no-restricted-imports': ['error', { patterns: [
      { group: FAKES, message: 'In-memory lists and the fake backend are for tests and the demo only.' },
      { group: forbidden, message, allowTypeImports: true },
      ...(files[0].startsWith('src/components') ? [] : [BUTTONS])
    ] }]
  }
});

module.exports = [
  { ignores: ['test/**', 'scripts/**', '*.config.js', 'src/ai/contract/api.ts', 'src/**/loc/*.js'] },
  ...spfxProfile,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname,
        project: './tsconfig.json'
      }
    },
    rules: {
      // `null` has a meaning in this code: it empties a SharePoint column, `undefined` leaves it alone.
      '@rushstack/no-new-null': 'off',
      // A component may use a smaller one that stands below it in the same file. They run after the file is loaded.
      '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: false, variables: false }],
      // Reports every variable that is assigned after an await, also when nothing else can change it.
      'require-atomic-updates': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Direct HTML is allowed in <RichText> only.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Use <RichText> from src/components, which cleans the HTML.'
        }
      ]
    }
  },
  border(['src/{webparts,shell}/**'], ['@pnp/*'], 'SharePoint is reached through src/data only.'),
  border(['src/components/**', 'src/loc/**'], [...SHAREPOINT, '**/data/**', '**/features/**', '**/ai/**'], 'Shared parts know no storage and no feature.'),
  border(['src/domain/**'], ['../*', ...SHAREPOINT, 'react'], 'The domain imports nothing.'),
  border(['src/rules/**'], ['../*', ...SHAREPOINT, 'react'], 'Rules are pure functions and import nothing from outside.'),
  border(['src/data/**'], ['**/services', '**/services/**', '**/features/**', '**/components', '**/components/**', 'react'], 'Stores only read and write.'),
  border(['src/services/**'], [...SHAREPOINT, '**/data/sharepoint', '**/data/sharepoint/**', '**/features/**', '**/components', '**/components/**', 'react'], 'Services work on src/data/contracts.ts.'),
  border(['src/ai/**'], [...SHAREPOINT, '**/data/sharepoint', '**/data/sharepoint/**', '**/features/**'], 'The AI area reaches SharePoint through stores.'),
  border(['src/provisioning/**'], ['**/features/**', '**/components', '**/components/**', 'react'], 'Setup has no user interface here.'),
  border(['src/libraries/**'], [...SHAREPOINT, '**/data/**', '**/features/**', 'react'], 'The library is a thin layer over the services.'),
  border(['src/features/**'], [...SHAREPOINT, '**/data/**', '**/provisioning/SharePointProvisioner', '../../ai', '../../ai/**'], 'Screens use services through useServices().',
    ['src/features/assistant/**', 'src/features/aiAdmin/**']),
  border(['src/features/{assistant,aiAdmin}/**'], [...SHAREPOINT, '**/data/**'], 'Screens use services through useServices().'),
  {
    files: ['src/features/**', 'src/services/**', 'src/components/**', 'src/ai/**', 'src/rules/**', 'src/libraries/**'],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'no-restricted-globals': ['error', { name: 'fetch', message: 'Requests go through the host or a store.' }] }
  },
  {
    // Tests build patterns from fixed texts and contain hostile links on purpose.
    files: ['**/*.test.ts', '**/*.test.tsx', '**/testing/**'],
    rules: { '@rushstack/security/no-unsafe-regexp': 'off', 'no-script-url': 'off' }
  }
];
