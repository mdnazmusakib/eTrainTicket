const { COACH_CODES, DEFAULT_COACHES } = require('../config/business');
const { getCoachClass } = require('./coachClasses');
const { buildCoachGrid } = require('./seatLayouts');

/**
 * Builds the coaches of a trip from the number of coaches of each class. The
 * order of the classes is the same on every train.
 *
 * @param {{ classCode: string, count: number }[]} counts
 * @returns {{ classCode: string, code: string, position: number, seatCount: number }[]}
 */
function buildCoachList(counts) {
  return DEFAULT_COACHES.flatMap(({ classCode }) =>
    Array(counts.find((one) => one.classCode === classCode)?.count ?? 0).fill(
      classCode,
    ),
  ).map((classCode, index) => ({
    classCode,
    code: COACH_CODES[index],
    position: index + 1,
    seatCount: buildCoachGrid(classCode).seatCount,
  }));
}

/**
 * Builds the standard coaches of one trip (BR-42, R24). Berth coaches are only
 * for night trains (R6.2).
 *
 * @param {boolean} isNight
 * @returns {{ classCode: string, code: string, position: number, seatCount: number }[]}
 */
function buildCoaches(isNight) {
  return buildCoachList(
    DEFAULT_COACHES.filter(
      ({ classCode }) => isNight || !getCoachClass(classCode).hasBerths,
    ),
  );
}

module.exports = { buildCoachList, buildCoaches };
