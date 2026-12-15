const { execFileSync } = require('node:child_process');

const { loadEnv } = require('../../src/config/loadEnv');
const {
  clearBookings,
  createTestClient,
  getTestDatabaseUrl,
} = require('./testDatabase');

/**
 * Jest runs this once before the integration tests. It applies every migration
 * that the test database does not have yet, so the tables match the schema.
 *
 * Then it deletes old bookings. WHY: browser tests, or a test run that was stopped,
 * leave bookings. A user with a booking cannot be deleted, but most test files
 * start by deleting all users.
 */
module.exports = async function migrateTestDatabase() {
  loadEnv();

  execFileSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
    {
      // WHY replace DATABASE_URL: the Prisma command always uses that name, and
      // here it must mean the test database, never the development one.
      env: {
        ...process.env,
        DATABASE_URL: getTestDatabaseUrl(process.env),
      },
      stdio: 'pipe',
    },
  );

  const prisma = createTestClient();
  await clearBookings(prisma);
  await prisma.$disconnect();
};
