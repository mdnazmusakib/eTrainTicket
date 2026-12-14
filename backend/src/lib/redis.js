const { createClient } = require('redis');

/**
 * Creates a Redis client and starts to connect. It does not wait, because the
 * server must also start when Redis is down (BR-31). The client tries again by
 * itself until Redis answers.
 *
 * @param {string} url for example rediss://default:password@host:6379 (the second "s" means encrypted)
 * @returns {import('redis').RedisClientType}
 */
function connectRedis(url) {
  const client = createClient({
    url,
    // WHY: without it, commands wait in a queue until Redis is back. A login
    // must not wait for that.
    disableOfflineQueue: true,
    socket: { connectTimeout: 5_000 },
  });
  let isDown = false;

  // Without this listener, a lost connection would stop the whole server.
  client.on('error', (error) => {
    // Only the first error: the client tries again many times.
    if (!isDown) {
      console.warn(`Redis is not available: ${error.code ?? error.name}`);
    }
    isDown = true;
  });
  client.on('ready', () => {
    isDown = false;
    console.log('Redis is connected.');
  });

  client.connect().catch(() => {
    // The listener above has already reported it.
  });

  return client;
}

module.exports = { connectRedis };
