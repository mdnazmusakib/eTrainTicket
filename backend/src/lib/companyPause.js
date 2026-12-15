const {
  COMPANY_PAUSE_MINUTES,
  COMPANY_PAUSE_TRIES,
} = require('../config/business');

/**
 * Remembers which payment companies do not answer, so that the next user does not
 * wait for nothing (BR-50). The name of this pattern is "circuit breaker".
 *
 * WHY in the memory of this server and not in Redis: it is only a hint. After a
 * restart, or on a second server, two users wait 10 seconds again. And it also
 * works when Redis is down.
 *
 * @param {object} needs
 * @param {() => Date} needs.now
 */
function createCompanyPause({ now }) {
  const misses = new Map();
  const pausedUntil = new Map();

  return {
    /** @param {string} company @returns {boolean} */
    isPaused: (company) => now() < (pausedUntil.get(company) ?? 0),

    /**
     * WHY the count stays after a pause: one more try without an answer is
     * enough for the next pause.
     *
     * @param {string} company
     */
    addMiss(company) {
      const count = (misses.get(company) ?? 0) + 1;
      misses.set(company, count);

      if (count >= COMPANY_PAUSE_TRIES) {
        pausedUntil.set(
          company,
          new Date(now().getTime() + COMPANY_PAUSE_MINUTES * 60_000),
        );
      }
    },

    /** @param {string} company it has answered, so everything is fine again */
    clear(company) {
      misses.delete(company);
      pausedUntil.delete(company);
    },
  };
}

module.exports = { createCompanyPause };
