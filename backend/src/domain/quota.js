const { QUOTA_CUTOFF_PERCENT } = require('../config/business');

/**
 * Divides the seats of one class between the boarding stations, for the time
 * before the open pool (R7.3, R7.4, BR-18, BR-19). A station far from the
 * destination gets more seats.
 *
 * @example calculateQuotas([0, 50, 80, 100], 30) // [20, 10, 0, 0]
 *
 * @param {number[]} stopKms distance of every stop from the origin, in route order
 * @param {number} seatCount all seats of the class
 * @returns {number[]} seats for each stop, in the same order. Together they are always seatCount.
 */
function calculateQuotas(stopKms, seatCount) {
  const routeKm = stopKms.at(-1);
  const weights = stopKms.map((km) =>
    // Whole numbers on both sides, as in fare.js.
    km * 100 <= routeKm * QUOTA_CUTOFF_PERCENT ? routeKm - km : 0,
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const quotas = weights.map((weight) =>
    Math.floor((seatCount * weight) / totalWeight),
  );
  const given = quotas.reduce((sum, quota) => sum + quota, 0);
  // Rounding down leaves some seats over. The origin gets them (BR-18).
  quotas[0] += seatCount - given;

  return quotas;
}

module.exports = { calculateQuotas };
