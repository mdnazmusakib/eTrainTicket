/** @type {import('jest').Config} */
module.exports = {
  // The backend runs in Node, not in a browser, so no fake browser is needed.
  testEnvironment: 'node',

  // The only folders Jest looks at. src/ is here because Jest can only measure
  // coverage for files inside roots. The test files themselves live in tests/.
  roots: ['<rootDir>/src', '<rootDir>/tests'],

  // Measure all source files, even ones no test loads, so untested files show as 0%.
  collectCoverageFrom: ['src/**/*.js'],
  coverageDirectory: 'coverage',
};
