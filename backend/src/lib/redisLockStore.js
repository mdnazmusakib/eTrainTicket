/**
 * Locks all keys or none. Redis runs a script as one step, so two users can
 * never both see "everything is free".
 */
const LOCK_SCRIPT = `
  for _, key in ipairs(KEYS) do
    if redis.call('EXISTS', key) == 1 then
      return 0
    end
  end
  for _, key in ipairs(KEYS) do
    redis.call('SET', key, ARGV[1], 'PX', ARGV[2])
  end
  return 1
`;

/** Deletes only locks with our own token. */
const UNLOCK_SCRIPT = `
  for _, key in ipairs(KEYS) do
    if redis.call('GET', key) == ARGV[1] then
      redis.call('DEL', key)
    end
  end
`;

/**
 * @param {import('redis').RedisClientType} client
 * @param {string} prefix put before every key, so different programs can share one Redis
 * @returns {import('./seatLock').LockStore}
 */
function createRedisLockStore(client, prefix) {
  const withPrefix = (keys) => keys.map((key) => `${prefix}${key}`);

  return {
    async lock({ keys, token, ms }) {
      const answer = await client.eval(LOCK_SCRIPT, {
        keys: withPrefix(keys),
        arguments: [token, String(ms)],
      });
      return answer === 1;
    },

    unlock({ keys, token }) {
      return client.eval(UNLOCK_SCRIPT, {
        keys: withPrefix(keys),
        arguments: [token],
      });
    },
  };
}

module.exports = { createRedisLockStore };
