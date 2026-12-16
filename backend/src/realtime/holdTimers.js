const { logger } = require('../lib/logger');

/** A timer can ring a little too early. Then the hold would not be over yet. */
const SAFETY_MS = 100;

/**
 * Ends every hold right after its last second, so open seat pages show the seat
 * as free at once. Big ticket sites do the same.
 *
 * WHY this is only for comfort: timers are lost when the server restarts. Every
 * check compares the time itself, and the job every minute finds the rest.
 *
 * WHY no timer is ever stopped: after a release or a payment, it finds nothing
 * that is over, and does nothing.
 *
 * @param {object} needs
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {ReturnType<import('../services/bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {() => Date} needs.now
 */
function startHoldTimers({ events, bookingLifecycle, now }) {
  events.on('hold.saved', ({ tripId, expiresAt }) => {
    const timer = setTimeout(
      () => {
        bookingLifecycle
          .expireOverdue({ tripId })
          .catch((error) => logger.error('A hold timer failed:', error));
      },
      expiresAt - now() + SAFETY_MS,
    );
    // The server may stop without waiting for it.
    timer.unref();
  });
}

module.exports = { startHoldTimers };
