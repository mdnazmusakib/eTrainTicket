const { EventEmitter } = require('node:events');

const { logger } = require('../lib/logger');

/**
 * Tells other parts of the app what has happened. So the booking code does not
 * need to know who listens: timers and open seat pages now, more later (AD-14).
 *
 * Send an event only AFTER the transaction is saved. If the database takes the
 * change back, the screens would show something that never happened.
 *
 * - `seats.changed` { tripId }: seats were taken or are free again
 * - `hold.saved` { tripId, expiresAt }: a hold has a new end
 */
function createEventBus() {
  const emitter = new EventEmitter();

  return {
    /**
     * @param {'seats.changed' | 'hold.saved'} name
     * @param {(data: any) => void} listener
     */
    on(name, listener) {
      emitter.on(name, (data) => {
        // WHY: the booking is already saved. A problem in a listener must not
        // look like a failed booking.
        try {
          listener(data);
        } catch (error) {
          logger.error(`A listener of "${name}" failed:`, error);
        }
      });
    },

    /**
     * @param {'seats.changed' | 'hold.saved'} name
     * @param {object} data
     */
    emit(name, data) {
      emitter.emit(name, data);
    },
  };
}

module.exports = { createEventBus };
