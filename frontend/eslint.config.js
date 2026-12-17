import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/** @type {import('eslint').Linter.Config[]} */
export default [
  { ignores: ['coverage/', 'dist/', 'node_modules/'] },

  js.configs.recommended,

  // Finds wrong use of React hooks, for example a hook called inside an if.
  reactHooks.configs.flat.recommended,

  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      // This code runs in the browser, so fetch and document exist but process does not.
      globals: { ...globals.browser, __LIVE_URL__: 'readonly' },
    },
  },

  {
    files: ['**/*.test.{js,jsx}', 'tests/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.jest, ...globals.node } },
  },

  // Node runs this file, not the browser.
  {
    files: ['vite.config.js'],
    languageOptions: { globals: globals.node },
  },
];
