/**
 * Does the same as the Redis window store, but in memory. So most tests need no
 * Redis and no internet. windowStore.test.js runs the same tests on both, so
 * they cannot become different without notice.
 *
 * @returns {import('../../src/lib/rateLimiter').WindowStore}
 */
function createMemoryWindowStore() {
  const timesByKey = new Map();

  return {
    async hit({ key, limit, windowMs, now }) {
      const times = (timesByKey.get(key) ?? []).filter(
        (time) => time > now - windowMs,
      );
      timesByKey.set(key, times);

      if (times.length < limit) {
        times.push(now);
        return 0;
      }

      return times[0] + windowMs - now;
    },
  };
}

module.exports = { createMemoryWindowStore };
