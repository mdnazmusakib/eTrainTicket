/** @typedef {import('@prisma/client').BookingStatus} BookingStatus */

/**
 * Every allowed change of a booking (R5.2, BR-11, BR-15). What is not in this
 * table can never happen.
 *
 * @type {Record<BookingStatus, BookingStatus[]>}
 */
const ALLOWED_MOVES = Object.freeze({
  HELD: ['PENDING_PAYMENT', 'EXPIRED', 'CANCELLED'],
  // Back to HELD: the payment failed, but there is still time (BR-15).
  PENDING_PAYMENT: ['CONFIRMED', 'HELD', 'EXPIRED', 'CANCELLED'],
  CONFIRMED: ['CANCELLED'],
  // The money came too late, but the seats are still free (BR-15).
  EXPIRED: ['CONFIRMED'],
  CANCELLED: [],
});

/** Seats that nobody has paid for yet. These bookings end by themselves. */
const HOLD_STATUSES = Object.freeze(['HELD', 'PENDING_PAYMENT']);

/** These bookings keep their seats. */
const SEAT_STATUSES = Object.freeze([...HOLD_STATUSES, 'CONFIRMED']);

/**
 * @param {BookingStatus} status
 * @returns {boolean} true while nobody has paid and the time still counts
 */
function isHold(status) {
  return HOLD_STATUSES.includes(status);
}

/**
 * @param {BookingStatus} status
 * @returns {boolean} true while the booking keeps its seats and counts for the daily limit
 */
function keepsSeats(status) {
  return SEAT_STATUSES.includes(status);
}

/**
 * @param {BookingStatus} from
 * @param {BookingStatus} to
 * @throws {Error} when this change is not allowed. Services check first and
 *   give a friendly message, so this error always means a bug.
 */
function assertCanMove(from, to) {
  if (!ALLOWED_MOVES[from].includes(to)) {
    throw new Error(`A booking cannot go from ${from} to ${to}`);
  }
}

module.exports = {
  HOLD_STATUSES,
  SEAT_STATUSES,
  assertCanMove,
  isHold,
  keepsSeats,
};
