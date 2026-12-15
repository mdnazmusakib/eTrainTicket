/** Booking status -> what people read. */
export const STATUS_TEXT = {
  HELD: 'Held for you',
  PENDING_PAYMENT: 'Waiting for the payment',
  CONFIRMED: 'Paid',
  EXPIRED: 'The time is over',
  CANCELLED: 'Released',
};

/** @param {number} paisa fares are always whole taka (BR-24) */
export function formatFare(paisa) {
  return `৳${(paisa / 100).toLocaleString('en')}`;
}

/** @param {number} count @returns {string} for example "1 seat" or "3 seats" */
export function countSeats(count) {
  return `${count} seat${count === 1 ? '' : 's'}`;
}

/**
 * Says why there are no seats, or which ones the user can buy (R7).
 *
 * @param {'NOT_OPEN' | 'QUOTA' | 'OPEN' | 'CLOSED'} phase
 * @param {number} freeSeats of the class
 * @returns {string | null}
 */
export function getSaleNote(phase, freeSeats) {
  if (phase === 'NOT_OPEN') {
    return 'Tickets for this train are not on sale yet.';
  }
  if (phase === 'CLOSED') {
    return 'Online sales for this train have ended.';
  }
  if (phase === 'QUOTA') {
    return freeSeats === 0
      ? 'No seats for this journey right now. Until 48 hours before departure, every station has its own seats, and only journeys to the last station are sold.'
      : `Your station has ${countSeats(freeSeats)} left in this class. From 48 hours before departure, all free seats are sold together.`;
  }
  return freeSeats === 0 ? 'All seats of this class are taken.' : null;
}
