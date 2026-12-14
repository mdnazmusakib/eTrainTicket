/**
 * Keeps the cached texts in Redis, which deletes them by itself after the time.
 *
 * @param {import('redis').RedisClientType} client
 * @param {string} prefix so that other Redis keys never clash with these
 * @returns {import('./cache').CacheStore}
 */
function createRedisCacheStore(client, prefix) {
  return {
    get: (key) => client.get(prefix + key),
    set: (key, text, seconds) =>
      client.set(prefix + key, text, {
        expiration: { type: 'EX', value: seconds },
      }),
  };
}

module.exports = { createRedisCacheStore };
