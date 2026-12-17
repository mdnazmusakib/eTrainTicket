const js = require('@eslint/js');
const globals = require('globals');

/**
 * ESLint "flat config": a list of settings objects, read from top to bottom.
 *
 * WHY no formatting rules here: ESLint finds likely bugs, Prettier handles the
 * layout. One job per tool means they never disagree.
 *
 * @type {import('eslint').Linter.Config[]}
 */
module.exports = [
  // Generated or downloaded files: not our code, so do not check them.
  { ignores: ['coverage/', 'node_modules/'] },

  // ESLint's own recommended rules, for example no-unused-vars and no-undef.
  js.configs.recommended,

  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      // This project uses require() and module.exports, not import/export.
      sourceType: 'commonjs',
      // Names Node provides, such as process. Without this, no-undef reports them.
      globals: globals.node,
    },
  },

  {
    // logger.js hides personal data, "console" does not (DB5).
    files: ['src/**/*.js'],
    ignores: ['src/lib/logger.js'],
    rules: { 'no-console': 'error' },
  },

  {
    // WHY only tests: describe() or expect() used in src/ is a mistake we want reported.
    files: ['tests/**/*.js'],
    languageOptions: { globals: globals.jest },
  },

  {
    // k6 runs these files itself, and it only knows import and export.
    files: ['tests/load/*.k6.js'],
    languageOptions: { sourceType: 'module' },
  },
];
