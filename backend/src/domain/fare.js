const {
  EXTRA_COACH_SURCHARGE_PERCENT,
  MIN_DISTANCE_PERCENT,
  RATES_PAISA_PER_KM,
  SERVICE_CHARGE_PAISA,
  STANDING,
} = require('../config/business');

const PAISA_PER_TAKA = 100;

/**
 * Where a ticket is sold: the website, or the counter in a station (BR-06).
 *
 * @typedef {import('@prisma/client').BookingChannel} BookingChannel
 */

/**
 * @typedef {object} Fare all amounts are whole numbers in paisa (1 taka = 100 paisa)
 * @property {number} basePaisa the price without the service charge, always whole taka
 * @property {number} serviceChargePaisa
 * @property {number} totalPaisa what the passenger pays
 */

/**
 * Calculates the price of one ticket (R9, BR-23, BR-24).
 *
 * WHY no decimals anywhere: a computer cannot store 1.35 exactly. With decimals,
 * 180 km x 1.35 is 243.00000000000003, and rounding up gives 244 instead of 243.
 * So everything stays a whole number, and the only division is the last step.
 *
 * @example calculateFare({ km: 260, routeKm: 260, classCode: 'SHOVAN' }).totalPaisa // 37100
 *
 * @param {object} journey
 * @param {number} journey.km from the boarding station to the destination
 * @param {number} journey.routeKm the whole route of the train
 * @param {string} journey.classCode
 * @param {boolean} [journey.isExtra] a seat in an XTRA coach costs 20% or 30% more (BR-43)
 * @param {boolean} [journey.isHoliday] every seat of a holiday train costs the same more. It is never added twice
 * @param {boolean} [journey.isStanding] a standing ticket costs half, at least 60 and at most 120 taka (BR-23)
 * @param {BookingChannel} [journey.channel] only online tickets have the service charge
 * @returns {Fare}
 * @throws {Error} when the class has no rate
 */
function calculateFare({
  km,
  routeKm,
  classCode,
  isExtra = false,
  isHoliday = false,
  isStanding = false,
  channel = 'ONLINE',
}) {
  const rate = RATES_PAISA_PER_KM[classCode];
  if (!rate) {
    throw new Error(`No fare rate for class: ${classCode}`);
  }

  // The distance x 100, because the minimum is a percentage (R9.2).
  const billable = Math.max(km * 100, routeKm * MIN_DISTANCE_PERCENT);
  // After the minimum, and before the rounding (BR-24).
  const percent =
    100 + (isExtra || isHoliday ? EXTRA_COACH_SURCHARGE_PERCENT[classCode] : 0);
  const divisor = 100 * 100 * PAISA_PER_TAKA * (isStanding ? 2 : 1);
  const baseTaka = Math.ceil((billable * rate * percent) / divisor);

  const farePaisa = baseTaka * PAISA_PER_TAKA;
  const basePaisa = isStanding
    ? Math.min(
        STANDING.MAX_FARE_PAISA,
        Math.max(STANDING.MIN_FARE_PAISA, farePaisa),
      )
    : farePaisa;
  const serviceChargePaisa = SERVICE_CHARGE_PAISA[channel];
  return {
    basePaisa,
    serviceChargePaisa,
    totalPaisa: basePaisa + serviceChargePaisa,
  };
}

module.exports = { calculateFare };
