// Vite builds the app; Jest does not use Vite, so Babel translates the code for tests only.
const babelOptions = {
  presets: [
    // Modern JavaScript and import/export -> what this Node version's require() understands.
    ['@babel/preset-env', { targets: { node: 'current' } }],
    // JSX -> plain function calls. "automatic" means files need no `import React`.
    ['@babel/preset-react', { runtime: 'automatic' }],
  ],
};

/** @type {import('jest').Config} */
export default {
  // A simulated browser, so components can render without opening a real one.
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  // WHY not the normal 5 seconds: when Jest stops a slow test in the middle, React
  // still works on it, and every later test of the file fails too. A slow moment of
  // the PC is no bug. A test that really hangs still fails.
  testTimeout: 30_000,
  // Vite writes this value into the code (see vite.config.js).
  globals: { __LIVE_URL__: '' },
  // Tests never open a real live connection.
  moduleNameMapper: {
    '^socket\\.io-client$': '<rootDir>/tests/fakeSocket.js',
  },
  transform: { '\\.jsx?$': ['babel-jest', babelOptions] },

  // Measure all source files, even ones no test loads, so untested files show as 0%.
  collectCoverageFrom: ['src/**/*.{js,jsx}'],
  coverageDirectory: 'coverage',
};
