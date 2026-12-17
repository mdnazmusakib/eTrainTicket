// BEGINNER VERSION, only for learning. Production: backend/src/domain/fare.js
// It calculates with decimal numbers, so 180 km in SHOVAN costs 244 taka, not 243.
// 6 of 21 tests of fare.test.js fail with it.

// The price of one ticket.

const RATES = {
  AC_B: 5.75,
  AC_S: 3.85,
  SNIGDHA: 3.2,
  F_BERTH: 3.35,
  F_SEAT: 2.25,
  F_CHAIR: 2.05,
  S_CHAIR: 1.65,
  SHOVAN: 1.35,
};

function calculateFare({ km, routeKm, classCode, isStanding }) {
  // Short journeys pay for at least 60% of the route.
  let billableKm = km;
  if (billableKm < routeKm * 0.6) {
    billableKm = routeKm * 0.6;
  }

  let fare = billableKm * RATES[classCode];
  if (isStanding) {
    fare = fare / 2;
  }

  // Round up to whole taka, then add the service charge.
  const baseTaka = Math.ceil(fare);
  const totalTaka = baseTaka + 20;

  // 1 taka = 100 paisa
  return {
    basePaisa: baseTaka * 100,
    serviceChargePaisa: 2000,
    totalPaisa: totalTaka * 100,
  };
}

module.exports = { calculateFare };
