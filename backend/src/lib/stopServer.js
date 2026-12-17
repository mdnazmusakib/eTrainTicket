const { logger } = require('./logger');

/** Render waits 30 seconds, and then it ends the program itself. */
const MAX_STOP_MS = 25_000;

/**
 * Creates the function that stops the server without breaking anything.
 *
 * WHY: at every new version, the hosting company stops the old server. Without
 * this, somebody who pays in this moment gets an error.
 *
 * @param {object} needs
 * @param {() => Promise<unknown>} needs.stopJobs
 * @param {import('socket.io').Server} needs.io
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {import('redis').RedisClientType} needs.redis
 * @param {(code: number) => void} [needs.exit]
 * @returns {() => Promise<void>}
 */
function createStopServer({
  stopJobs,
  io,
  prisma,
  redis,
  exit = process.exit,
}) {
  return async () => {
    logger.info('The server finishes its work and stops.');
    // A request that hangs must not keep the old server alive forever.
    const timer = setTimeout(() => exit(1), MAX_STOP_MS);

    try {
      // Closes the live lines and takes no new requests. Waits for the open ones.
      await Promise.all([io.close(), stopJobs()]);
      // Only now: the last requests needed them.
      await prisma.$disconnect();
      redis.destroy();
      exit(0);
    } catch (error) {
      logger.error('The server did not stop cleanly:', error);
      exit(1);
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { createStopServer };
