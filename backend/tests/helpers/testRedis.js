const { spawnSync } = require('node:child_process');

const { loadEnv } = require('../../src/config/loadEnv');

/**
 * "npm run test:redis": runs the tests of the rate limits, the cache and the seat
 * locks on the Redis in REDIS_URL.
 * It uses its own key names and deletes only those.
 */
loadEnv();

if (!process.env.REDIS_URL) {
  console.error('REDIS_URL is missing. Add it to backend/.env.');
  process.exit(1);
}

const { status } = spawnSync(
  process.execPath,
  [
    // Without ".js": Jest allows only this name.
    require.resolve('jest/bin/jest'),
    '--selectProjects',
    'integration',
    '--runInBand',
    'tests/integration/windowStore',
    'tests/integration/redisCacheStore',
    'tests/integration/lockStore',
  ],
  {
    env: { ...process.env, REDIS_URL_TEST: process.env.REDIS_URL },
    stdio: 'inherit',
  },
);

process.exit(status ?? 1);
