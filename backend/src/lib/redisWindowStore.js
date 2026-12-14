const crypto = require('node:crypto');

/**
 * A sliding window: one sorted list per key, with the time of each allowed
 * request. Redis runs a script as one step, so nobody can add a request between
 * the counting and the adding.
 */
const HIT_SCRIPT = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local window = tonumber(ARGV[2])
  local limit = tonumber(ARGV[3])

  -- Forget the requests that are too old to count.
  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)

  if redis.call('ZCARD', key) < limit then
    redis.call('ZADD', key, now, ARGV[4])
    -- Redis deletes the whole list when nobody comes back.
    redis.call('PEXPIRE', key, window)
    return 0
  end

  -- Full: wait until the oldest request is too old.
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return tonumber(oldest[2]) + window - now
`;

/**
 * @param {import('redis').RedisClientType} client
 * @param {string} prefix put before every key, so different programs can share one Redis
 * @returns {import('./rateLimiter').WindowStore}
 */
function createRedisWindowStore(client, prefix) {
  return {
    hit({ key, limit, windowMs, now }) {
      return client.eval(HIT_SCRIPT, {
        keys: [`${prefix}${key}`],
        arguments: [
          String(now),
          String(windowMs),
          String(limit),
          // Two requests in the same millisecond need different names.
          `${now}-${crypto.randomUUID()}`,
        ],
      });
    },

    clear(key) {
      return client.del(`${prefix}${key}`);
    },
  };
}

module.exports = { createRedisWindowStore };
