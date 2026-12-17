const { withTimeout } = require('../lib/withTimeout');

/** A health check must answer fast, also when the database hangs. */
const MAX_WAIT_MS = 2_000;

/**
 * @param {{ prisma: import('@prisma/client').PrismaClient, timeoutMs?: number }} needs
 */
function createHealthService({ prisma, timeoutMs = MAX_WAIT_MS }) {
  return {
    /**
     * Can the app do its work now? WHY without Redis: the app also works when
     * Redis is down (BR-31).
     *
     * @returns {Promise<boolean>}
     */
    async isReady() {
      try {
        await withTimeout(prisma.$queryRaw`SELECT 1`, timeoutMs);
        return true;
      } catch {
        return false;
      }
    },
  };
}

module.exports = { createHealthService };
