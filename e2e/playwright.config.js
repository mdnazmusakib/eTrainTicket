const { defineConfig, devices } = require('@playwright/test');

// WHY own ports: your normal servers use 3000 and 5173 with your development
// database. These tests must never touch them.
const BACKEND_URL = 'http://127.0.0.1:3100';
const FRONTEND_URL = 'http://localhost:5174';

// GitHub Actions sets CI=true. On your own PC it is not set.
const isCI = Boolean(process.env.CI);

module.exports = defineConfig({
  testDir: './tests',

  // Fail in CI if someone forgot a test.only, because it silently skips all other tests.
  forbidOnly: isCI,

  // A CI machine can be slow for a moment, so try a failed test once more there.
  // On your PC a failure shows immediately.
  retries: isCI ? 1 : 0,

  // WHY not the normal 5 and 30 seconds: a registration checks the password twice,
  // and bcrypt is slow on purpose (AD-65). On a PC with little free memory, that was
  // sometimes more than 5 seconds. A test still fails when something never comes.
  expect: { timeout: 20_000 },
  timeout: 120_000,

  // "list" prints each test. "html" writes a report you can open in a browser.
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    // Lets tests write page.goto('/') instead of the full address.
    baseURL: FRONTEND_URL,
    // Records every step when a failed test is tried again, to see what went wrong.
    trace: 'on-first-retry',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  // Playwright starts both servers, waits until each URL answers, and stops them at the end.
  webServer: [
    {
      // The real app with the test database and a fake mailbox.
      command: 'node tests/helpers/e2eServer.js',
      cwd: '../backend',
      url: `${BACKEND_URL}/api/health`,
      reuseExistingServer: false,
    },
    {
      // The built website, like online. A second "npm run dev" in the same
      // folder is not allowed while yours is running.
      command: 'npm run build && npm run preview -- --port 5174 --strictPort',
      cwd: '../frontend',
      env: { BACKEND_URL },
      url: FRONTEND_URL,
      reuseExistingServer: false,
    },
  ],
});
