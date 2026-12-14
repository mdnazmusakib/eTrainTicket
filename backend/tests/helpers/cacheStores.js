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

module.exports = { NO_CACHE, createMemoryCacheStore };
