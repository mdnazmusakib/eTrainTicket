/**
 * Does the same as the Redis lock store, but in memory. Locks never end by
 * themselves here: a test is finished long before that.
 *
 * @returns {import('../../src/lib/seatLock').LockStore & { locks: Map<string, string> }}
 */
function createMemoryLockStore() {
  const locks = new Map();

  return {
    locks,

    async lock({ keys, token }) {
      if (keys.some((key) => locks.has(key))) {
        return false;
      }
      keys.forEach((key) => locks.set(key, token));
      return true;
    },

    async unlock({ keys, token }) {
      keys
        .filter((key) => locks.get(key) === token)
        .forEach((key) => locks.delete(key));
    },
  };
}

module.exports = { createMemoryLockStore };
