/** More keys than this are not needed, and more could fill the memory. */
const MAX_KEYS = 10_000;

/**
 * Does the same as the Redis window store, but in the memory of this server. The
 * app uses it while Redis is down, and most tests use it always.
 * windowStore.test.js runs the same tests on both, so they cannot become
 * different without notice.
 *
 * @param {{ maxKeys?: number }} [options]
 * @returns {import('./rateLimiter').WindowStore}
 */
function createMemoryWindowStore({ maxKeys = MAX_KEYS } = {}) {
  /** @type {Map<string, number[]>} */
  const timesByKey = new Map();

  return {
    async hit({ key, limit, windowMs, now }) {
      const times = (timesByKey.get(key) ?? []).filter(
        (time) => time > now - windowMs,
      );
      const isAllowed = times.length < limit;
      if (isAllowed) {
        times.push(now);
      }

      // Delete and add again: the keys that were used last are then at the end.
      timesByKey.delete(key);
      timesByKey.set(key, times);
      if (timesByKey.size > maxKeys) {
        // WHY: an attacker can invent new keys all the time.
        const [oldestKey] = timesByKey.keys();
        timesByKey.delete(oldestKey);
      }

      return isAllowed ? 0 : times[0] + windowMs - now;
    },

    async clear(key) {
      timesByKey.delete(key);
    },
  };
}

module.exports = { createMemoryWindowStore };
