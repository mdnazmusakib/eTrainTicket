const {
  FREE_RELEASE_MINUTES,
  FREE_RELEASES_PER_DAY,
  HOLD_WAIT_MINUTES,
  HOLD_WAIT_RESET_HOURS,
} = require('../config/business');
const { toServiceDate } = require('./serviceDate');

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * @typedef {object} OldBooking
 * @property {import('@prisma/client').BookingStatus} status
 * @property {Date} createdAt
 * @property {Date | null} endedAt when it was released, or its time was over
 * @property {{ status: import('@prisma/client').PaymentStatus, finishedAt: Date | null }[]} payments
 */

/**
 * What a booking means for the waiting time.
 *
 * @param {OldBooking} booking
 */
function toEvent({ status, createdAt, endedAt, payments }) {
  const paid = payments.find((payment) => payment.status === 'PAID');
  if (paid) {
    return { type: 'PAID', at: paid.finishedAt };
  }
  // Not the fault of the user: we could not open the payment page, or the money
  // came too late.
  const isExcused = payments.some((payment) =>
    ['NOT_STARTED', 'REFUNDED'].includes(payment.status),
  );
  if (!endedAt || isExcused) {
    return null;
  }
  const isQuickRelease =
    status === 'CANCELLED' &&
    endedAt - createdAt <= FREE_RELEASE_MINUTES * MINUTE_MS;

  return {
    type: isQuickRelease ? 'QUICK_RELEASE' : 'UNPAID',
    at: endedAt,
    startedAt: createdAt,
  };
}

/**
 * Says until when a user cannot hold seats on a trip, because they did not pay
 * for earlier ones (BR-32).
 *
 * @param {OldBooking[]} bookings of one user on one trip, in any order
 * @returns {Date | null} may be in the past. null = no unpaid hold counts
 */
function getWaitUntil(bookings) {
  const events = bookings
    .map(toEvent)
    .filter(Boolean)
    .sort((a, b) => a.at - b.at);
  const releasesByDay = new Map();
  let count = 0;
  let lastEnd = null;

  for (const { type, at, startedAt } of events) {
    if (type === 'PAID') {
      count = 0;
      lastEnd = null;
      continue;
    }
    if (type === 'QUICK_RELEASE') {
      const day = toServiceDate(at).getTime();
      const releases = (releasesByDay.get(day) ?? 0) + 1;
      releasesByDay.set(day, releases);
      if (releases <= FREE_RELEASES_PER_DAY) {
        continue;
      }
    }
    if (lastEnd && startedAt - lastEnd >= HOLD_WAIT_RESET_HOURS * HOUR_MS) {
      count = 0;
    }
    count += 1;
    lastEnd = at;
  }

  if (!lastEnd) {
    return null;
  }
  const minutes = HOLD_WAIT_MINUTES[count - 1] ?? HOLD_WAIT_MINUTES.at(-1);
  return new Date(lastEnd.getTime() + minutes * MINUTE_MS);
}

module.exports = { getWaitUntil };
