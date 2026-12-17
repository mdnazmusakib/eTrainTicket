/**
 * @typedef {object} CoachClass
 * @property {string} displayName the name people see
 * @property {string} description one sentence for people who choose a class (R6.3)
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
    description:
      'Air-conditioned sleeping berth (lower or upper) for comfort at night.',
    isAirConditioned: true,
    hasBerths: true,
  }),
  AC_S: Object.freeze({
    displayName: 'AC Seat',
    description: 'Air-conditioned reclining seat for day and night journeys.',
    isAirConditioned: true,
    hasBerths: false,
  }),
  SNIGDHA: Object.freeze({
    displayName: 'Snigdha',
    description:
      'Air-conditioned chair with soft cushions, at a middle AC fare.',
    isAirConditioned: true,
    hasBerths: false,
  }),
  F_BERTH: Object.freeze({
    displayName: 'First Berth',
    description:
      'Sleeping berth in first class, without AC. More privacy and space.',
    isAirConditioned: false,
    hasBerths: true,
  }),
  F_CHAIR: Object.freeze({
    displayName: 'First Chair',
    description: 'Soft first-class chair without AC, with extra legroom.',
    isAirConditioned: false,
    hasBerths: false,
  }),
  F_SEAT: Object.freeze({
    displayName: 'First Seat',
    description: 'First-class seat without AC, wider than in regular coaches.',
    isAirConditioned: false,
    hasBerths: false,
  }),
  S_CHAIR: Object.freeze({
    displayName: 'Shovan Chair',
    description:
      'Reclining chair without AC. One of the most common low-price choices.',
    isAirConditioned: false,
    hasBerths: false,
  }),
  SHOVAN: Object.freeze({
    displayName: 'Shovan',
    description: 'Simple bench or chair without AC, at the lowest fare.',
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
