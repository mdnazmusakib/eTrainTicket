/** A trip with its train, and the stops in route order. */
const TRIP_WITH_STOPS = {
  id: true,
  serviceDate: true,
  departureAt: true,
  specialOccasion: true,
  train: {
    select: {
      number: true,
      nameEn: true,
      nameBn: true,
      stops: {
        orderBy: { stopIndex: 'asc' },
        select: {
          km: true,
          arriveMin: true,
          arriveDayOffset: true,
          departMin: true,
          departDayOffset: true,
          station: { select: { code: true, nameEn: true } },
        },
      },
    },
  },
};

/**
 * Adds the trips that do not exist yet, and returns only the new ones.
 *
 * WHY skipDuplicates: the unique constraint (trainId, serviceDate) decides what
 * is new. Asking first ("does it exist?") is unsafe, because another run can
 * add the same trip between the question and the insert.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ trainId: number, serviceDate: Date, departureAt: Date }[]} trips
 * @returns {Promise<{ id: number, trainId: number }[]>}
 */
function insertNewTrips(tx, trips) {
  return tx.trip.createManyAndReturn({
    data: trips,
    skipDuplicates: true,
    select: { id: true, trainId: true },
  });
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ tripId: number, classCode: string, code: string, position: number, seatCount: number }[]} coaches
 * @returns {Promise<number>} how many were added
 */
async function insertCoaches(tx, coaches) {
  const { count } = await tx.coach.createMany({ data: coaches });

  return count;
}

/**
 * Finds the trips of some dates whose train stops at all of these stations, in
 * any order. One query for everything, not one query per train.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ stationCodes: string[], serviceDates: Date[] }} filter
 */
function findTripsWithStops(db, { stationCodes, serviceDates }) {
  return db.trip.findMany({
    where: {
      serviceDate: { in: serviceDates },
      AND: stationCodes.map((code) => ({
        train: { stops: { some: { station: { code } } } },
      })),
    },
    select: TRIP_WITH_STOPS,
  });
}

/**
 * Finds one trip with its coaches.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} id
 * @param {string} [classCode] only coaches of this class; without it, all
 */
function findTripWithCoaches(db, id, classCode) {
  return db.trip.findUnique({
    where: { id },
    select: {
      ...TRIP_WITH_STOPS,
      coaches: {
        // For Prisma, undefined means "no condition".
        where: { classCode },
        orderBy: { position: 'asc' },
        select: { id: true, code: true, classCode: true, seatCount: true },
      },
    },
  });
}

/**
 * Adds up the seats of all coaches, for each trip and class.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number[]} tripIds
 * @returns {Promise<Map<number, { code: string, seatCount: number }[]>>} by trip id, always in the same class order
 */
async function countSeatsByClass(db, tripIds) {
  const groups = await db.coach.groupBy({
    by: ['tripId', 'classCode'],
    where: { tripId: { in: tripIds } },
    orderBy: { classCode: 'asc' },
    _sum: { seatCount: true },
  });

  const classesByTrip = new Map(tripIds.map((id) => [id, []]));
  for (const { tripId, classCode, _sum } of groups) {
    classesByTrip
      .get(tripId)
      .push({ code: classCode, seatCount: _sum.seatCount });
  }

  return classesByTrip;
}

module.exports = {
  TRIP_WITH_STOPS,
  countSeatsByClass,
  findTripWithCoaches,
  findTripsWithStops,
  insertCoaches,
  insertNewTrips,
};
