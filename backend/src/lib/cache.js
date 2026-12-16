const { withTimeout } = require('./withTimeout');
const { logger } = require('./logger');

/**
 * Keeps texts for some time. In the app, this is Redis.
 *
 * @typedef {object} CacheStore
 * @property {(key: string) => Promise<string | null>} get null when the text is unknown or too old
 * @property {(key: string, text: string, seconds: number) => Promise<unknown>} set
 */

/**
 * Creates the cache (R14, BR-30). It only makes reading faster. Every problem
 * with the store means "ask the database", and never an error for the user.
 *
 * @param {object} needs
 * @param {CacheStore} needs.store
 * @param {number} [needs.timeoutMs] how long to wait for the store
 */
function createCache({ store, timeoutMs = 1_000 }) {
  const warn = (error) =>
    logger.warn(`The cache does not work: ${error.message}`);

  /**
   * Returns the saved value. When there is none, loads it and saves it.
   *
   * The value must be plain JSON data. WHY: a Date would come back as a text.
   *
   * @template T
   * @param {string} key
   * @param {number} seconds how long the value may be used
   * @param {() => Promise<T>} load asks the database
   * @returns {Promise<T>}
   */
  async function getOrLoad(key, seconds, load) {
    try {
      const text = await withTimeout(store.get(key), timeoutMs);
      if (text !== null) {
        return JSON.parse(text);
      }
    } catch (error) {
      warn(error);
      // WHY no saving: a second try would only make the user wait longer.
      return load();
    }

    const value = await load();
    // WHY no await: the user does not have to wait until it is saved.
    store.set(key, JSON.stringify(value), seconds).catch(warn);

    return value;
  }

  return { getOrLoad };
}

module.exports = { createCache };
