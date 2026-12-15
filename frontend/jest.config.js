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
  // Tests never open a real live connection.
  moduleNameMapper: {
    '^socket\\.io-client$': '<rootDir>/tests/fakeSocket.js',
  },
  transform: { '\\.jsx?$': ['babel-jest', babelOptions] },

  // Measure all source files, even ones no test loads, so untested files show as 0%.
  collectCoverageFrom: ['src/**/*.{js,jsx}'],
  coverageDirectory: 'coverage',
};
