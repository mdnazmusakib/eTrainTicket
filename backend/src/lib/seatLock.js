const crypto = require('node:crypto');

const { SEAT_LOCK_MS } = require('../config/business');
const { ConflictError } = require('./errors');
const { withTimeout } = require('./withTimeout');
const { logger } = require('./logger');

/**
 * Keeps locks for some seconds. In the app, this is Redis.
 *
 * @typedef {object} LockStore
 * @property {(lock: { keys: string[], token: string, ms: number }) => Promise<boolean>} lock
 *   locks all keys or none; false when somebody else has one of them
 * @property {(lock: { keys: string[], token: string }) => Promise<unknown>} unlock
 *   opens only locks with this token
 */

/**
 * Creates the short lock in front of a hold (R30, BR-31). It tells the slower
 * user "somebody is faster" without any work for the database. It is NOT the
 * protection: when the store does not answer, the hold goes on, and the database
 * decides.
 *
 * @param {object} needs
 * @param {LockStore} needs.store
 * @param {number} [needs.timeoutMs] how long to wait for the store
 */
function createSeatLock({ store, timeoutMs = 1_000 }) {
  const warn = (error) =>
    logger.warn(`The seat lock does not work: ${error.message}`);

  /**
   * Runs the work while the keys are locked.
   *
   * @template T
   * @param {string[]} keys
   * @param {() => Promise<T>} work
   * @returns {Promise<T>}
   * @throws {ConflictError} when somebody else has locked one of the keys
   */
  async function withLock(keys, work) {
    // WHY a random token: a very slow request must not open the lock of the
    // next user, after its own lock has ended.
    const token = crypto.randomUUID();
    let isLocked;
    try {
      isLocked = await withTimeout(
        store.lock({ keys, token, ms: SEAT_LOCK_MS }),
        timeoutMs,
      );
    } catch (error) {
      warn(error);
      return work();
    }

    if (!isLocked) {
      throw new ConflictError(
        'SEAT_TAKEN',
        'Somebody else is taking one of these seats right now. Please choose another seat.',
      );
    }
    try {
      return await work();
    } finally {
      // WHY no await: the user does not have to wait for it.
      store.unlock({ keys, token }).catch(warn);
    }
  }

  return { withLock };
}

module.exports = { createSeatLock };
