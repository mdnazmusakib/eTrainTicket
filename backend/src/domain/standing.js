const { STANDING } = require('../config/business');
const { getSalesPhase } = require('./salesWindow');
const { addDays, toServiceDate } = require('./serviceDate');

/**
 * Says if standing tickets are sold at this moment (BR-21). The sale starts later
 * than the one for seats, at 00:00 on the day before the journey, and ends together
 * with it.
 *
 * WHY never QUOTA: at that time, every train leaves in less than 48 hours.
 *
 * @param {object} trip
 * @param {Date} trip.departureAt when the train leaves its origin
 * @param {Date} trip.boardingAt when it leaves the passenger's station
 * @param {boolean} trip.isCancelled
 * @param {Date} now
 * @param {import('./fare').BookingChannel} [channel]
 * @returns {'NOT_OPEN' | 'OPEN' | 'CLOSED' | 'CANCELLED'}
 */
function getStandingPhase(trip, now, channel) {
  const phase = getSalesPhase(trip, now, channel);
  if (phase === 'CANCELLED' || phase === 'CLOSED') {
    return phase;
  }
  const firstDay = addDays(toServiceDate(trip.boardingAt), -STANDING.OPEN_DAYS);

  return toServiceDate(now) < firstDay ? 'NOT_OPEN' : 'OPEN';
}

/**
 * @typedef {object} StandingCoach
 * @property {number} coachId
 * @property {number} used how many people stand there, on the fullest part of the journey
 */

/**
 * How many people can still get a standing ticket for this journey.
 *
 * @param {StandingCoach[]} coaches
 * @returns {number}
 */
function countFreePlaces(coaches) {
  return coaches.reduce(
    (sum, { used }) => sum + STANDING.MAX_PER_COACH - used,
    0,
  );
}

/**
 * Chooses the coach with the fewest standing passengers, so nobody stands in a full
 * coach next to an empty one.
 *
 * @param {StandingCoach[]} coaches in the order of the train
 * @returns {number | null} the id, or null when all coaches are full
 */
function chooseCoach(coaches) {
  const least = Math.min(...coaches.map(({ used }) => used));

  return least < STANDING.MAX_PER_COACH
    ? coaches.find(({ used }) => used === least).coachId
    : null;
}

module.exports = { chooseCoach, countFreePlaces, getStandingPhase };
