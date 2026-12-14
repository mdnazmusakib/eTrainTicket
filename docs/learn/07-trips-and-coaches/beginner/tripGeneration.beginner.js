// P1 subtask 3: trips and coaches (2026-12-14).
// Study snapshot, not maintained, not imported by the app.
// It was src/services/tripGeneration.service.js and passed the tests for normal runs.

const { TRIP_DAYS } = require('../config/business');
const { buildCoaches } = require('../domain/coachComposition');
const { runsAsNightTrain } = require('../domain/nightTrain');
const {
  addDays,
  runsOnDate,
  toDepartureMoment,
  toServiceDate,
} = require('../domain/serviceDate');

async function generateTrips(prisma, now, days = TRIP_DAYS) {
  const today = toServiceDate(now);
  const trains = await prisma.train.findMany({
    where: { isSpecial: false },
    include: { stops: { orderBy: { stopIndex: 'asc' } } },
  });

  let tripCount = 0;
  let coachCount = 0;
  for (let day = 0; day < days; day = day + 1) {
    const serviceDate = addDays(today, day);

    for (const train of trains) {
      if (!runsOnDate(train.offDay, serviceDate)) {
        continue;
      }

      const existingTrip = await prisma.trip.findFirst({
        where: { trainId: train.id, serviceDate: serviceDate },
      });
      if (existingTrip) {
        continue;
      }

      const trip = await prisma.trip.create({
        data: {
          trainId: train.id,
          serviceDate: serviceDate,
          departureAt: toDepartureMoment(serviceDate, train.stops[0].departMin),
        },
      });
      tripCount = tripCount + 1;

      for (const coach of buildCoaches(runsAsNightTrain(train))) {
        await prisma.coach.create({ data: { ...coach, tripId: trip.id } });
        coachCount = coachCount + 1;
      }
    }
  }

  return { trips: tripCount, coaches: coachCount };
}

module.exports = { generateTrips };
