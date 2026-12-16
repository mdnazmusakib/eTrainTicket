const { COACH_CODES, MAX_EXTRA_COACHES } = require('../config/business');
const { buildCoachGrid } = require('./seatLayouts');
const { addDays } = require('./serviceDate');

/**
 * @param {Date} firstDate
 * @param {Date} lastDate this day counts too
 * @returns {Date[]} every day of the period
 */
function listDates(firstDate, lastDate) {
  const dates = [];
  for (let date = firstDate; date <= lastDate; date = addDays(date, 1)) {
    dates.push(date);
  }

  return dates;
}

/**
 * Builds the XTRA coaches that one plan adds to one trip (R25.1). Each one gets
 * the first name that is free, so a name can come back after a removal.
 *
 * @example one SHOVAN coach, and XTRA-KA is there: XTRA-KHA
 *
 * @param {{ id: number, classCode: string, coachCount: number }} plan
 * @param {{ code: string, planId?: number | null }[]} coaches what the trip has now, an XTRA coach has a planId
 * @returns {{ planId: number, classCode: string, code: string, position: number, seatCount: number }[]}
 */
function buildExtraCoaches({ id, classCode, coachCount }, coaches) {
  const usedCodes = new Set(coaches.map(({ code }) => code));
  const normalCount = coaches.filter(({ planId }) => !planId).length;
  const { seatCount } = buildCoachGrid(classCode);

  return COACH_CODES.slice(0, MAX_EXTRA_COACHES)
    .map((letter, index) => ({
      planId: id,
      classCode,
      code: `XTRA-${letter}`,
      // Behind the normal coaches.
      position: normalCount + index + 1,
      seatCount,
    }))
    .filter(({ code }) => !usedCodes.has(code))
    .slice(0, coachCount);
}

module.exports = { buildExtraCoaches, listDates };
