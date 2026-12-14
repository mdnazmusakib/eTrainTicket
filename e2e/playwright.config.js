const { defineConfig, devices } = require('@playwright/test');

// GitHub Actions sets CI=true. On your own PC it is not set.
const isCI = Boolean(process.env.CI);

module.exports = defineConfig({
  testDir: './tests',

  // Fail in CI if someone forgot a test.only, because it silently skips all other tests.
  forbidOnly: isCI,

  // A CI machine can be slow for a moment, so try a failed test once more there.
  // On your PC a failure shows immediately.
  retries: isCI ? 1 : 0,

  // "list" prints each test. "html" writes a report you can open in a browser.
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    // Lets tests write page.goto('/') instead of the full address.
    baseURL: 'http://localhost:5173',
    // Records every step when a failed test is tried again, to see what went wrong.
    trace: 'on-first-retry',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  // Playwright starts both servers, waits until each URL answers, and stops them at the end.
  webServer: [
    {
      command: 'npm start',
      cwd: '../backend',
      url: 'http://localhost:3000/api/health',
      // On your PC, use a server that is already running. CI always starts a fresh one.
      reuseExistingServer: !isCI,
    },
    {
      command: 'npm run dev',
      cwd: '../frontend',
      url: 'http://localhost:5173',
      reuseExistingServer: !isCI,
    },
  ],
});
