const {
  OPEN_POOL_HOURS,
  SALES_CLOSE_MINUTES,
  SALES_OPEN_DAYS,
} = require('../config/business');

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * - NOT_OPEN: more than 10 days before the departure
 * - QUOTA: only journeys to the last station, and each station has its own seats
 * - OPEN: every journey, from all free seats
 * - CLOSED: the train leaves the boarding station in 30 minutes or less
 *
 * @typedef {'NOT_OPEN' | 'QUOTA' | 'OPEN' | 'CLOSED'} SalesPhase
 */

/**
 * Says how tickets are sold online at this moment (R7.1, R7.6, BR-17).
 *
 * WHY two departures: the opening times are the same for the whole train, so
 * they count from its origin. The end counts from the passenger's own station,
 * because the train may get there many hours later.
 *
 * @param {object} trip
 * @param {Date} trip.departureAt when the train leaves its origin
 * @param {Date} trip.boardingAt when it leaves the passenger's station
 * @param {Date} now
 * @returns {SalesPhase}
 */
function getSalesPhase({ departureAt, boardingAt }, now) {
  if (boardingAt - now <= SALES_CLOSE_MINUTES * MINUTE_MS) {
    return 'CLOSED';
  }
  if (departureAt - now <= OPEN_POOL_HOURS * HOUR_MS) {
    return 'OPEN';
  }
  if (departureAt - now <= SALES_OPEN_DAYS * DAY_MS) {
    return 'QUOTA';
  }
  return 'NOT_OPEN';
}

module.exports = { getSalesPhase };
