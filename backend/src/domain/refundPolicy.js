const {
  REFUND_EARLY_MINIMUM_PAISA,
  REFUND_SLABS,
} = require('../config/business');

const HOUR_MS = 60 * 60_000;

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/**
 * Says if a passenger can get money back for these tickets (BR-40). The same
 * answer is for the page before the purchase and for the cancellation.
 *
 * @param {{ isExtra: boolean, trip: { specialOccasion: boolean } }} booking isExtra = the seats are in XTRA coaches
 * @returns {boolean}
 */
function isRefundable({ isExtra, trip }) {
  return !isExtra && !trip.specialOccasion;
}

/**
 * Says if a paid ticket can be cancelled now, and how much money goes back (R22).
 *
 * WHY the rows are data in business.js, and no "if" for each one: a new price list
 * then changes one table, and no logic.
 *
 * @example SHOVAN, 351 + 20 taka, 3 days before: 35.10 stays, 315.90 goes back
 *
 * @param {object} booking
 * @param {string} booking.classCode
 * @param {boolean} booking.isExtra
 * @param {{ departureAt: Date, specialOccasion: boolean, cancelledAt?: Date | null }} booking.trip departureAt is the time at the first station of the train (Sakib, 2026-12-16)
 * @param {{ basePaisa: number, serviceChargePaisa: number }[]} booking.seats
 * @param {Date} now
 * @returns {{ phase: 'TRIP_CANCELLED' | 'NO_REFUNDS' | 'TOO_LATE' } | {
 *   phase: 'OPEN',
 *   percent: number,
 *   deductionPaisa: number,
 *   refundPaisa: number,
 *   serviceChargePaisa: number,
 *   validUntil: Date,
 * }} serviceChargePaisa never goes back (R22.7). After validUntil, the refund is smaller.
 */
function getCancellation(booking, now) {
  const { classCode, trip, seats } = booking;
  // First: these tickets get everything back, also in an XTRA coach.
  if (trip.cancelledAt) {
    return { phase: 'TRIP_CANCELLED' };
  }
  if (!isRefundable(booking)) {
    return { phase: 'NO_REFUNDS' };
  }

  const msLeft = trip.departureAt - now;
  // The rows go from early to late, so the first one that fits is the cheapest.
  const slab = REFUND_SLABS.find(
    ({ fromHours }) => msLeft >= fromHours * HOUR_MS,
  );
  if (!slab) {
    return { phase: 'TOO_LATE' };
  }

  const { fromHours, percent } = slab;
  const minimum = slab.minimumPaisa ?? REFUND_EARLY_MINIMUM_PAISA[classCode];
  // Fares are whole taka, so a percentage in paisa is always a whole number.
  const deductions = seats.map(({ basePaisa }) =>
    Math.min(basePaisa, Math.max((basePaisa * percent) / 100, minimum)),
  );
  const deductionPaisa = sum(deductions);

  return {
    phase: 'OPEN',
    percent,
    deductionPaisa,
    refundPaisa: sum(seats.map(({ basePaisa }) => basePaisa)) - deductionPaisa,
    serviceChargePaisa: sum(
      seats.map(({ serviceChargePaisa }) => serviceChargePaisa),
    ),
    validUntil: new Date(trip.departureAt.getTime() - fromHours * HOUR_MS),
  };
}

module.exports = { getCancellation, isRefundable };
