const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

const { toConnection } = require('./databaseConnection');

/**
 * How long an unused connection stays open. WHY not the normal 10 seconds: after a
 * short quiet time, all connections were closed. When many people then came at once,
 * opening them again took longer than the booking itself (load test, 2026-12-17).
 */
const IDLE_CONNECTION_MS = 5 * 60 * 1000;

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
    adapter: new PrismaPg({
      ...toConnection(databaseUrl),
      idleTimeoutMillis: IDLE_CONNECTION_MS,
    }),
  });
}

module.exports = { createPrismaClient };
