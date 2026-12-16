const { TRIP_DAYS } = require('../config/business');
const { buildCoaches } = require('../domain/coachComposition');
const { buildExtraCoaches } = require('../domain/extraCoaches');
const { runsAsNightTrain } = require('../domain/nightTrain');
const {
  addDays,
  runsOnDate,
  toMoment,
  toServiceDate,
} = require('../domain/serviceDate');
const extraCoachRepository = require('../repositories/extraCoach.repository');
const trainRepository = require('../repositories/train.repository');
const tripRepository = require('../repositories/trip.repository');

// WHY longer than Prisma's 5 seconds: one day has about 2,200 coaches, and a
// second run at the same moment has to wait until the first one is finished.
const TRANSACTION_OPTIONS = { maxWait: 30_000, timeout: 60_000 };

/** Adds the missing trips of one date, each with its normal and XTRA coaches. */
async function generateDay(prisma, serviceDate, trains) {
  const runningTrains = trains.filter((train) =>
    runsOnDate(train.offDay, serviceDate),
  );
  const coachesByTrain = new Map(
    runningTrains.map((train) => [
      train.id,
      buildCoaches(runsAsNightTrain(train)),
    ]),
  );

  // WHY one transaction per day: a trip is never visible without its coaches.
  // And if day 7 fails, days 1 to 6 stay, and the next run continues there.
  return prisma.$transaction(async (tx) => {
    // WHY: an organizer may add XTRA coaches at this moment. Without the lock,
    // the organizer would not see the new trip, and we would not see the plan.
    await trainRepository.lockForTripGeneration(tx, [...coachesByTrain.keys()]);
    const plans = await extraCoachRepository.findPlans(tx, {
      firstDate: serviceDate,
      lastDate: serviceDate,
    });

    const newTrips = await tripRepository.insertNewTrips(
      tx,
      runningTrains.map((train) => ({
        trainId: train.id,
        serviceDate,
        departureAt: toMoment(serviceDate, train.departMin),
      })),
    );
    const coachCount = await tripRepository.insertCoaches(
      tx,
      newTrips.flatMap(({ id, trainId }) =>
        plans
          .filter((plan) => plan.trainId === trainId)
          .reduce(
            // Each plan sees the coaches of the plans before it.
            (coaches, plan) => [
              ...coaches,
              ...buildExtraCoaches(plan, coaches),
            ],
            coachesByTrain.get(trainId),
          )
          .map((coach) => ({ ...coach, tripId: id })),
      ),
    );

    return { trips: newTrips.length, coaches: coachCount };
  }, TRANSACTION_OPTIONS);
}

/**
 * Makes sure that today and the following days have their trips (R2.2, BR-13).
 * Trips that already exist are never changed, so it is safe to run it again.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {Date} now passed in, so that tests can choose the date
 * @param {number} [days] how many days, today included
 * @returns {Promise<{ trips: number, coaches: number }>} how many were added
 */
async function generateTrips(prisma, now, days = TRIP_DAYS) {
  const today = toServiceDate(now);
  const trains = await trainRepository.findRegularTrains(prisma);
  const added = { trips: 0, coaches: 0 };

  for (let day = 0; day < days; day += 1) {
    const { trips, coaches } = await generateDay(
      prisma,
      addDays(today, day),
      trains,
    );
    added.trips += trips;
    added.coaches += coaches;
  }

  return added;
}

module.exports = { generateTrips };
