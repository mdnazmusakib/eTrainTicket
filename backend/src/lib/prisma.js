const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

/**
 * Creates a database client. The caller must call $disconnect() when finished.
 *
 * WHY the address is a parameter: the app, the seed and the tests each pass
 * their own, so no code can connect to a database by accident.
 *
 * @param {string | undefined} databaseUrl for example postgresql://user:pass@localhost:5432/etrain_dev
 * @returns {PrismaClient}
 * @throws {Error} when the address is missing
 */
function createPrismaClient(databaseUrl) {
  // WHY this check: without an address the driver silently tries its own
  // defaults, and the error that follows does not mention the missing setting.
  if (!databaseUrl) {
    throw new Error(
      'The database address is missing. Copy .env.example to .env and fill it in.',
    );
  }

  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
}

module.exports = { createPrismaClient };
