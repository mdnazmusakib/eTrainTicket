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
 * @param {() => Date} needs.now
 * @param {number} [needs.timeoutMs] how long to wait for the store
 */
function createRateLimiter({ store, now, timeoutMs = 1_000 }) {
  /**
   * Counts one request.
   *
   * @param {Rule} rule
   * @param {string} who for example "ip:10.0.0.1" or "user:7"
   * @throws {TooManyRequestsError} when the limit is reached
   */
  async function hit({ name, limit, windowMs }, who) {
    let waitMs;

    try {
      waitMs = await withTimeout(
        store.hit({
          key: `${name}:${who}`,
          limit,
          windowMs,
          now: now().getTime(),
        }),
        timeoutMs,
      );
    } catch (error) {
      // WHY let it pass: when Redis is down, people must still be able to log
      // in and book (BR-31). The limits only slow down attackers.
      console.warn(`Rate limit "${name}" was not checked: ${error.message}`);
      return;
    }

    if (waitMs > 0) {
      throw new TooManyRequestsError(Math.ceil(waitMs / 1000));
    }
  }

  return { hit };
}

module.exports = { createRateLimiter };
