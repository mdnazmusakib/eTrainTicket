/**
 * @typedef {object} CoachClass
 * @property {string} displayName the name people see
 * @property {boolean} isAirConditioned
 * @property {boolean} hasBerths true = beds, false = seats. Only night trains carry berths (BR-16).
 */

/**
 * The 8 coach classes (R6.1). The keys are the codes used everywhere in the app.
 *
 * WHY frozen: every request shares this object. Without freezing, one wrong
 * line of code could change a class for all users until the server restarts.
 *
 * @type {Readonly<Record<string, Readonly<CoachClass>>>}
 */
const COACH_CLASSES = Object.freeze({
  AC_B: Object.freeze({
    displayName: 'AC Berth',
    isAirConditioned: true,
    hasBerths: true,
  }),
  AC_S: Object.freeze({
    displayName: 'AC Seat',
    isAirConditioned: true,
    hasBerths: false,
  }),
  SNIGDHA: Object.freeze({
    displayName: 'Snigdha',
    isAirConditioned: true,
    hasBerths: false,
  }),
  F_BERTH: Object.freeze({
    displayName: 'First Berth',
    isAirConditioned: false,
    hasBerths: true,
  }),
  F_CHAIR: Object.freeze({
    displayName: 'First Chair',
    isAirConditioned: false,
    hasBerths: false,
  }),
  F_SEAT: Object.freeze({
    displayName: 'First Seat',
    isAirConditioned: false,
    hasBerths: false,
  }),
  S_CHAIR: Object.freeze({
    displayName: 'Shovan Chair',
    isAirConditioned: false,
    hasBerths: false,
  }),
  SHOVAN: Object.freeze({
    displayName: 'Shovan',
    isAirConditioned: false,
    hasBerths: false,
  }),
});

/**
 * Finds a coach class by its code.
 *
 * @param {string} code for example 'SHOVAN'
 * @returns {Readonly<CoachClass>}
 * @throws {Error} when the code is not one of the 8 classes
 */
function getCoachClass(code) {
  // WHY Object.hasOwn: COACH_CLASSES['toString'] exists on every object, so a
  // plain lookup would accept it as a coach class.
  if (!Object.hasOwn(COACH_CLASSES, code)) {
    throw new Error(`Unknown coach class: "${code}"`);
  }

  return COACH_CLASSES[code];
}

module.exports = { COACH_CLASSES, getCoachClass };
