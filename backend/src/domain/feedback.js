const { FEEDBACK_DAYS } = require('../config/business');

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Can the passenger say something about this journey now (BR-27)?
 *
 * @param {object} booking
 * @param {import('@prisma/client').BookingStatus} booking.status
 * @param {Date} booking.arrivalAt at the station of the passenger
 * @param {object | null} booking.feedback what was already sent
 * @param {Date} now
 * @returns {'NONE' | 'TOO_EARLY' | 'OPEN' | 'DONE' | 'CLOSED'} NONE = there was no paid journey
 */
function getFeedbackPhase({ status, arrivalAt, feedback }, now) {
  if (status !== 'CONFIRMED') {
    return 'NONE';
  }
  if (feedback) {
    return 'DONE';
  }
  if (now < arrivalAt) {
    return 'TOO_EARLY';
  }

  return now - arrivalAt < FEEDBACK_DAYS * DAY_MS ? 'OPEN' : 'CLOSED';
}

/**
 * The number that people see, for example 4.3 (BR-27).
 *
 * @param {{ starsSum: number, ratingCount: number }} [total]
 * @returns {{ average: number, count: number } | null} null = no ratings yet
 */
function toRating(total) {
  if (!total) {
    return null;
  }
  const { starsSum, ratingCount } = total;

  return {
    // WHY "times 10" first: 43 / 10 is the nearest number to 4.3. Other ways
    // can give 4.300000000000001.
    average: Math.round((starsSum * 10) / ratingCount) / 10,
    count: ratingCount,
  };
}

module.exports = { getFeedbackPhase, toRating };
