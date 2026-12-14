const { COACH_CODES, DEFAULT_COACHES } = require('../config/business');
const { getCoachClass } = require('./coachClasses');
const { buildCoachGrid } = require('./seatLayouts');

/**
 * Builds the standard coaches of one trip (BR-42, R24). Berth coaches are only
 * for night trains (R6.2).
 *
 * @param {boolean} isNight
 * @returns {{ classCode: string, code: string, position: number, seatCount: number }[]}
 */
function buildCoaches(isNight) {
  return DEFAULT_COACHES.filter(
    ({ classCode }) => isNight || !getCoachClass(classCode).hasBerths,
  )
    .flatMap(({ classCode, count }) => Array(count).fill(classCode))
    .map((classCode, index) => ({
      classCode,
      code: COACH_CODES[index],
      position: index + 1,
      seatCount: buildCoachGrid(classCode).seatCount,
    }));
}

module.exports = { buildCoaches };
