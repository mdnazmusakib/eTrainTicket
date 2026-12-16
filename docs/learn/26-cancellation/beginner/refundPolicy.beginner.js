// Study snapshot of P7 part 1 (2026-12-16). Not maintained, not imported by the app.

// Beginner version: one "if" for every row of the rules.
function getCancellation(booking, now) {
  const { classCode, seats, trip } = booking;

  if (trip.specialOccasion) {
    return { phase: 'NO_REFUNDS' };
  }

  const hours = (trip.departureAt - now) / 1000 / 60 / 60;
  let percent;
  let minimum;
  let lastHour;

  if (hours >= 48) {
    percent = 10;
    lastHour = 48;
    if (['AC_B', 'AC_S', 'SNIGDHA'].includes(classCode)) {
      minimum = 4000;
    } else if (['F_BERTH', 'F_SEAT', 'F_CHAIR'].includes(classCode)) {
      minimum = 3000;
    } else {
      minimum = 2500;
    }
  } else if (hours >= 24) {
    percent = 25;
    minimum = 4000;
    lastHour = 24;
  } else if (hours >= 12) {
    percent = 50;
    minimum = 4000;
    lastHour = 12;
  } else if (hours >= 6) {
    percent = 75;
    minimum = 4000;
    lastHour = 6;
  } else {
    return { phase: 'TOO_LATE' };
  }

  let deductionPaisa = 0;
  let refundPaisa = 0;
  let serviceChargePaisa = 0;
  for (const seat of seats) {
    let deduction = (seat.basePaisa * percent) / 100;
    if (deduction < minimum) {
      deduction = minimum;
    }
    if (deduction > seat.basePaisa) {
      deduction = seat.basePaisa;
    }
    deductionPaisa += deduction;
    refundPaisa += seat.basePaisa - deduction;
    serviceChargePaisa += seat.serviceChargePaisa;
  }

  const validUntil = new Date(
    trip.departureAt.getTime() - lastHour * 60 * 60 * 1000,
  );
  return {
    phase: 'OPEN',
    percent,
    deductionPaisa,
    refundPaisa,
    serviceChargePaisa,
    validUntil,
  };
}

module.exports = { getCancellation };
