const { getTrainPosition } = require('../domain/trainPosition');
const tripRepository = require('../repositories/trip.repository');

const HOUR_MS = 60 * 60_000;

/** No train is longer on its way. Older ones do not have to be read. */
const LONGEST_HOURS = 24;

/**
 * The trips that run now, by the timetable.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {Date} time
 */
async function findRunningTrips(prisma, time) {
  const trips = await tripRepository.findTripsByDeparture(prisma, {
    from: new Date(time.getTime() - LONGEST_HOURS * HOUR_MS),
    until: time,
  });

  return trips.filter(
    (trip) => getTrainPosition(trip, time).phase === 'RUNNING',
  );
}

module.exports = { findRunningTrips };
