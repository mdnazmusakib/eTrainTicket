const {
  OPEN_POOL_HOURS,
  SALES_CLOSE_MINUTES,
  SALES_OPEN_DAYS,
} = require('../config/business');
const { addDays, toServiceDate } = require('./serviceDate');

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * - NOT_OPEN: before 00:00 of the day that is 10 days before the journey
 * - QUOTA: only journeys to the last station, and each station has its own seats
 * - OPEN: every journey, from all free seats
 * - CLOSED: the train leaves the boarding station in 30 minutes or less (at the
 *   counter: it has left)
 * - CANCELLED: the railway has cancelled the trip (R22.11)
 *
 * @typedef {'NOT_OPEN' | 'QUOTA' | 'OPEN' | 'CLOSED' | 'CANCELLED'} SalesPhase
 */

/**
 * Says how tickets are sold at this moment (R7.1, R7.6, BR-17).
 *
 * WHY two departures: the open pool starts for the whole train at once, so it
 * counts from the origin. The start and the end of the sale count from the
 * passenger's own station: the start from its day, like the calendar of the
 * search, and the end from its time.
 *
 * @param {object} trip
 * @param {Date} trip.departureAt when the train leaves its origin
 * @param {Date} trip.boardingAt when it leaves the passenger's station
 * @param {boolean} trip.isCancelled
 * @param {Date} now
 * @param {import('./fare').BookingChannel} [channel]
 * @returns {SalesPhase}
 */
function getSalesPhase(
  { departureAt, boardingAt, isCancelled },
  now,
  channel = 'ONLINE',
) {
  if (isCancelled) {
    return 'CANCELLED';
  }
  if (boardingAt - now <= SALES_CLOSE_MINUTES[channel] * MINUTE_MS) {
    return 'CLOSED';
  }
  if (departureAt - now <= OPEN_POOL_HOURS * HOUR_MS) {
    return 'OPEN';
  }
  const firstSaleDay = addDays(toServiceDate(boardingAt), -SALES_OPEN_DAYS);

  return toServiceDate(now) < firstSaleDay ? 'NOT_OPEN' : 'QUOTA';
}

module.exports = { getSalesPhase };
