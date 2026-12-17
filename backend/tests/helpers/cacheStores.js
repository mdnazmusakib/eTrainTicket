/** Remembers nothing, so every test sees the database. */
const NO_CACHE = { get: async () => null, set: async () => {} };

/**
 * A small cache in memory. "saved" shows what is inside.
 *
 * @returns {import('../../src/lib/cache').CacheStore & { saved: Map<string, { text: string, seconds: number }> }}
 */
function createMemoryCacheStore() {
  const saved = new Map();

  return {
    saved,
    get: async (key) => saved.get(key)?.text ?? null,
    set: async (key, text, seconds) => saved.set(key, { text, seconds }),
  };
}

/**
 * Like Redis: a saved text ends after its time.
 *
 * @returns {import('../../src/lib/cache').CacheStore}
 */
function createExpiringCacheStore() {
  const saved = new Map();

  return {
    async get(key) {
      const entry = saved.get(key);
      return entry && entry.endsAt > Date.now() ? entry.text : null;
    },
    async set(key, text, seconds) {
      saved.set(key, { text, endsAt: Date.now() + seconds * 1000 });
    },
  };
}

module.exports = {
  NO_CACHE,
  createExpiringCacheStore,
  createMemoryCacheStore,
};
