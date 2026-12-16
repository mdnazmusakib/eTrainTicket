/** Tickets for XTRA coaches and holiday trains (BR-40). */
export const NOT_REFUNDABLE =
  'This ticket is not refundable. You cannot cancel it after the payment.';

/** Booking status -> what people read. */
const STATUS_TEXT = {
  HELD: 'Held for you',
  PENDING_PAYMENT: 'Waiting for the payment',
  CONFIRMED: 'Paid',
  EXPIRED: 'The time is over',
  CANCELLED: 'Released',
};

/**
 * @param {{ status: string, trip: { cancelReason: string | null }, refunds: { reason: string }[] }} booking
 * @returns {boolean} false when the user had cancelled the ticket before (R22.11)
 */
export function isCancelledByRailway({ status, trip, refunds }) {
  return (
    status === 'CANCELLED' &&
    Boolean(trip.cancelReason) &&
    refunds.every(({ reason }) => reason !== 'CANCELLED_BY_USER')
  );
}

/**
 * @param {object} booking
 * @returns {string} a paid ticket (with a PNR) is cancelled, a hold is released
 */
export function getStatusText(booking) {
  const { status, pnr } = booking;
  if (isCancelledByRailway(booking)) {
    return 'Cancelled by the railway';
  }
  return status === 'CANCELLED' && pnr ? 'Cancelled' : STATUS_TEXT[status];
}

/** The payment companies. The server says which ones the user can choose. */
export const PROVIDER_TEXT = {
  SSLCOMMERZ: {
    name: 'SSLCommerz',
    text: 'Cards, mobile banking, internet banking',
  },
  SHURJOPAY: {
    name: 'shurjoPay',
    text: 'Cards, mobile banking, internet banking',
  },
  TEST: {
    name: 'Test page',
    text: 'For developers: buttons instead of a card',
  },
};

/** A payment without money -> the title on the page of the booking. */
export const FAILED_PAYMENT_TEXT = {
  FAILED: 'The payment did not work',
  CANCELLED: 'The payment was cancelled',
  NOT_STARTED: 'The payment page could not be opened',
};

/** Why money goes back (BR-15). */
export const REFUND_TEXT = {
  CANCELLED_BY_RAILWAY: 'The railway has cancelled this train.',
  CANCELLED_BY_USER: 'You have cancelled this ticket.',
  LATE_PAYMENT_NO_SEAT:
    'Your payment came after the end of your time, and your place on the train was not free any more.',
  RELEASED: 'You had released your place before your payment came.',
  RISKY_PAYMENT:
    'The payment company was not sure that this payment is safe, so we did not accept it.',
  SECOND_PAYMENT: 'This booking was already paid, so you have paid twice.',
};

/**
 * @param {number} paisa fares are always whole taka (BR-24), but refunds are not
 * @returns {string} for example "৳1,710" or "৳315.90"
 */
export function formatFare(paisa) {
  return `৳${(paisa / 100).toLocaleString('en', {
    minimumFractionDigits: paisa % 100 ? 2 : 0,
  })}`;
}

/**
 * @param {{ status: 'PENDING' | 'PAID', amountPaisa: number }[]} refunds
 * @returns {string[]} one sentence for the money on its way, one for the paid money
 */
export function getRefundNotes(refunds) {
  const addUp = (wanted) =>
    refunds
      .filter(({ status }) => status === wanted)
      .reduce((sum, { amountPaisa }) => sum + amountPaisa, 0);
  const notes = [
    ['Your refund is on its way', addUp('PENDING')],
    ['Your refund is paid', addUp('PAID')],
  ];

  return notes
    .filter(([, paisa]) => paisa > 0)
    .map(([text, paisa]) => `${text}: ${formatFare(paisa)}`);
}

/** @param {number} count @returns {string} for example "1 seat" or "3 seats" */
export function countSeats(count) {
  return `${count} seat${count === 1 ? '' : 's'}`;
}

/**
 * @param {number} count
 * @param {boolean} isStanding
 * @returns {string} for example "2 seats" or "1 standing ticket"
 */
export function countTickets(count, isStanding) {
  return isStanding ? `${count} standing ticket` : countSeats(count);
}

/**
 * Says why there are no standing tickets now (BR-21).
 *
 * @param {'NOT_OPEN' | 'OPEN' | 'CLOSED' | 'CANCELLED'} phase
 * @param {number} freePlaces
 * @param {boolean} [isCounter]
 * @returns {string | null} null = the user can buy one
 */
export function getStandingNote(phase, freePlaces, isCounter = false) {
  if (phase === 'NOT_OPEN') {
    return 'Standing tickets are sold from 00:00 on the day before the journey.';
  }
  if (phase === 'OPEN') {
    return freePlaces === 0
      ? 'All standing places on this way are taken. Only 5 people can stand in each coach.'
      : null;
  }
  return getSaleNote(phase, 0, isCounter);
}

/**
 * Says why there are no seats, or which ones the user can buy (R7).
 *
 * @param {'NOT_OPEN' | 'QUOTA' | 'OPEN' | 'CLOSED' | 'CANCELLED'} phase
 * @param {number} freeSeats of the class
 * @param {boolean} [isCounter] the counter sells until the train leaves (BR-06)
 * @returns {string | null}
 */
export function getSaleNote(phase, freeSeats, isCounter = false) {
  if (phase === 'NOT_OPEN') {
    return 'Tickets for this train are not on sale yet.';
  }
  if (phase === 'CANCELLED') {
    return 'The railway has cancelled this train. Please choose another one.';
  }
  if (phase === 'CLOSED') {
    return isCounter
      ? 'This train has already left this station.'
      : 'Online sales for this train have ended.';
  }
  if (phase === 'QUOTA') {
    return freeSeats === 0
      ? 'No seats for this journey right now. Until 48 hours before departure, every station has its own seats, and only journeys to the last station are sold.'
      : `Your station has ${countSeats(freeSeats)} left in this class. From 48 hours before departure, all free seats are sold together.`;
  }
  return freeSeats === 0 ? 'All seats of this class are taken.' : null;
}
