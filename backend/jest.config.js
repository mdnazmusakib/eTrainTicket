const shared = {
  // The backend runs in Node, not in a browser, so no fake browser is needed.
  testEnvironment: 'node',

  // The only folders Jest looks at. src/ is here because Jest can only measure
  // coverage for files inside roots. The test files themselves live in tests/.
  roots: ['<rootDir>/src', '<rootDir>/tests'],
};

/** @type {import('jest').Config} */
module.exports = {
  // WHY two projects: only integration and API tests need a database. Fast tests
  // still run on a computer without one: npm run test:unit.
  projects: [
    {
      ...shared,
      displayName: 'unit',
      testMatch: ['<rootDir>/tests/unit/**/*.test.js'],
    },
    {
      ...shared,
      displayName: 'integration',
      testMatch: [
        '<rootDir>/tests/integration/**/*.test.js',
        '<rootDir>/tests/api/**/*.test.js',
      ],
      globalSetup: '<rootDir>/tests/helpers/migrateTestDatabase.js',
    },
  ],

  // WHY not the normal 5 seconds: some tests check 10 passwords at once, and bcrypt
  // is slow on purpose. On a busy PC, that took longer (AD-65).
  testTimeout: 60_000,

  // Measure all source files, even ones no test loads, so untested files show as 0%.
  collectCoverageFrom: ['src/**/*.js'],
  coverageDirectory: 'coverage',
};
