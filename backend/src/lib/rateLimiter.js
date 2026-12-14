const { TooManyRequestsError } = require('./errors');

/**
 * @typedef {object} Rule
 * @property {string} name
 * @property {number} limit how many requests are allowed
 * @property {number} windowMs in any period of this length
 */

/**
 * Remembers the times of the last requests. Redis does this in the app, and a
 * small in-memory version does it in the tests.
 *
 * @typedef {object} WindowStore
 * @property {(request: { key: string, limit: number, windowMs: number, now: number }) => Promise<number>} hit
 *   returns 0 when the request is allowed, or else how many milliseconds to wait
 * @property {(key: string) => Promise<unknown>} clear forgets all requests of one key
 */

/** Rejects when the work takes too long. */
async function withTimeout(work, ms) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });

  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates the rate limiter (R15.1, BR-32).
 *
 * @param {object} needs
 * @param {WindowStore} needs.store
 * @param {WindowStore} needs.fallbackStore counts while the first store does not answer
 * @param {() => Date} needs.now
 * @param {number} [needs.timeoutMs] how long to wait for the store
 */
function createRateLimiter({ store, fallbackStore, now, timeoutMs = 1_000 }) {
  /**
   * WHY a second store and not "let everyone in": an attacker could break Redis
   * on purpose, for example by using up the free quota. People can still log in
   * and book (BR-31), but the limits stay.
   *
   * @template T
   * @param {(store: WindowStore) => Promise<T>} work
   * @returns {Promise<T>}
   */
  async function withFallback(work) {
    try {
      return await withTimeout(work(store), timeoutMs);
    } catch (error) {
      console.warn(`Rate limits use the memory store: ${error.message}`);
      return work(fallbackStore);
    }
  }

  /**
   * Counts one request.
   *
   * @param {Rule} rule
   * @param {string} who for example "ip:10.0.0.1" or "user:7"
   * @throws {TooManyRequestsError} when the limit is reached
   */
  async function hit({ name, limit, windowMs }, who) {
    const request = {
      key: `${name}:${who}`,
      limit,
      windowMs,
      now: now().getTime(),
    };
    const waitMs = await withFallback((target) => target.hit(request));

    if (waitMs > 0) {
      throw new TooManyRequestsError(Math.ceil(waitMs / 1000));
    }
  }

  /**
   * Forgets the counted requests, for example after a correct password.
   *
   * @param {Rule} rule
   * @param {string} who
   */
  async function reset({ name }, who) {
    await withFallback((target) => target.clear(`${name}:${who}`));
  }

  return { hit, reset };
}

module.exports = { createRateLimiter };
