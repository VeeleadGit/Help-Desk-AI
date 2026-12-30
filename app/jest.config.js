/** Runs the TypeScript sources directly: no SPFx build needed, so everybody can test while others work. */
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  setupFiles: ['<rootDir>/test/polyfills.js'],
  setupFilesAfterEnv: ['<rootDir>/test/setup.js'],
  transform: {
    '/loc/en-us\\.js$': '<rootDir>/test/amdLocTransform.js',
    '\\.(ts|tsx|js|mjs)$': ['ts-jest', { tsconfig: '<rootDir>/test/tsconfig.json', diagnostics: false }]
  },
  // These packages ship ES modules only.
  transformIgnorePatterns: ['/node_modules/(?!(@pnp|@fluentui|@microsoft/sp-|@microsoft/load-themed-styles|tslib)/)'],
  moduleNameMapper: {
    '\\.module\\.scss$': '<rootDir>/test/styleMock.js',
    '\\.(png|svg|jpg)$': '<rootDir>/test/fileMock.js',
    '^@fluentui/react$': '<rootDir>/node_modules/@fluentui/react/lib-commonjs/index.js',
    '^@fluentui/react/lib/(.*)$': '<rootDir>/node_modules/@fluentui/react/lib-commonjs/$1',
    '^HelpdeskWebPartStrings$': '<rootDir>/src/webparts/helpdesk/loc/en-us.js'
  },
  // Whole screens with real services; slow only when many people test at the same time.
  testTimeout: 60000,
  clearMocks: true
};
