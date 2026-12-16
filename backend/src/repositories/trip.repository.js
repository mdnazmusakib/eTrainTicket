/** A trip with its train, and the stops in route order. */
const TRIP_WITH_STOPS = {
  id: true,
  serviceDate: true,
  departureAt: true,
  specialOccasion: true,
  cancelledAt: true,
  cancelReason: true,
  currentStopIndex: true,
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
 * Adds the trips that do not exist yet, each with its coaches.
 *
 * WHY skipDuplicates: the unique constraint (trainId, serviceDate) decides what
 * is new. Asking first ("does it exist?") is unsafe, because another run can
 * add the same trip between the question and the insert.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ trainId: number, serviceDate: Date, departureAt: Date, specialOccasion?: boolean, coaches: object[] }[]} trips
 *   coaches without tripId
 * @returns {Promise<{ trips: number, coaches: number }>} how many were added
 */
async function insertNewTrips(tx, trips) {
  const toKey = ({ trainId, serviceDate }) =>
    `${trainId} ${serviceDate.toISOString()}`;
  const coachesByTrip = new Map(
    trips.map((trip) => [toKey(trip), trip.coaches]),
  );
  const added = await tx.trip.createManyAndReturn({
    data: trips.map(
      ({ trainId, serviceDate, departureAt, specialOccasion }) => ({
        trainId,
        serviceDate,
        departureAt,
        specialOccasion,
      }),
    ),
    skipDuplicates: true,
    select: { id: true, trainId: true, serviceDate: true },
  });
  const coachCount = await insertCoaches(
    tx,
    added.flatMap((trip) =>
      coachesByTrip.get(toKey(trip)).map((coach) => ({
        ...coach,
        tripId: trip.id,
      })),
    ),
  );

  return { trips: added.length, coaches: coachCount };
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
      removedAt: null,
      AND: stationCodes.map((code) => ({
        train: { stops: { some: { station: { code } } } },
      })),
    },
    select: TRIP_WITH_STOPS,
  });
}

/**
 * Finds one trip with its coaches, without the removed ones. A removed day of a
 * holiday train is not found.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} id
 * @param {string} [classCode] only coaches of this class; without it, all
 */
async function findTripWithCoaches(db, id, classCode) {
  const trip = await db.trip.findUnique({
    where: { id, removedAt: null },
    select: {
      ...TRIP_WITH_STOPS,
      coaches: {
        // For Prisma, undefined means "no condition".
        where: { classCode, removedAt: null },
        orderBy: { position: 'asc' },
        select: {
          id: true,
          code: true,
          classCode: true,
          seatCount: true,
          planId: true,
        },
      },
    },
  });

  return (
    trip && {
      ...trip,
      coaches: trip.coaches.map(({ planId, ...coach }) => ({
        ...coach,
        isExtra: planId !== null,
      })),
    }
  );
}

/**
 * Adds up the seats of all coaches, for each trip and class. XTRA coaches of a
 * class come as their own line (BR-40).
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number[]} tripIds
 * @returns {Promise<Map<number, { code: string, isExtra: boolean, seatCount: number }[]>>} by trip id, always in the same class order
 */
async function countSeatsByClass(db, tripIds) {
  const groups = await db.$queryRaw`
    SELECT "tripId", "classCode"::text, "planId" IS NOT NULL AS "isExtra",
           SUM("seatCount")::int AS "seatCount"
    FROM "Coach"
    WHERE "tripId" = ANY(${tripIds}) AND "removedAt" IS NULL
    GROUP BY "tripId", "Coach"."classCode", "isExtra"
    ORDER BY "Coach"."classCode", "isExtra"`;

  const classesByTrip = new Map(tripIds.map((id) => [id, []]));
  for (const { tripId, classCode, isExtra, seatCount } of groups) {
    classesByTrip.get(tripId).push({ code: classCode, isExtra, seatCount });
  }

  return classesByTrip;
}

/**
 * Says if the trip is cancelled or removed, and where the train is, and makes sure that the answer stays
 * true until the end of the transaction.
 *
 * WHY "FOR SHARE": many buyers may hold this lock together, so they do not wait
 * for each other. Only the cancellation or the removal of the trip must wait for
 * them, and they for it (AD-70).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} id
 * @returns {Promise<{ isCancelled: boolean, isRemoved: boolean, currentStopIndex: number | null }>}
 */
async function lockTrip(tx, id) {
  const [trip] = await tx.$queryRaw`
    SELECT "cancelledAt", "removedAt", "currentStopIndex"
    FROM "Trip" WHERE id = ${id} FOR SHARE`;

  return {
    isCancelled: trip.cancelledAt !== null,
    isRemoved: trip.removedAt !== null,
    currentStopIndex: trip.currentStopIndex,
  };
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number[]} ids
 * @returns {Promise<Set<number>>} the ones that the railway has cancelled
 */
async function findCancelledIds(db, ids) {
  const trips = await db.trip.findMany({
    where: { id: { in: ids }, cancelledAt: { not: null } },
    select: { id: true },
  });

  return new Set(trips.map(({ id }) => id));
}

/**
 * Marks a trip as cancelled. The question and the change are one step, so of two
 * clicks only one changes something.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} id
 * @param {{ cancelledAt: Date, cancelReason: string, cancelledById: number }} data
 * @returns {Promise<boolean>} false when it is cancelled or removed already, has left, or does not exist
 */
async function markCancelled(db, id, data) {
  const { count } = await db.trip.updateMany({
    where: {
      id,
      cancelledAt: null,
      removedAt: null,
      departureAt: { gt: data.cancelledAt },
    },
    data,
  });

  return count === 1;
}

/**
 * The train has reached its next stop. The question and the change are one step, so
 * of two TTEs only one changes something.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} id
 * @param {{ from: number | null, to: number }} stops
 * @returns {Promise<boolean>} false when somebody else was faster
 */
async function moveToStop(tx, id, { from, to }) {
  const { count } = await tx.trip.updateMany({
    where: { id, currentStopIndex: from, cancelledAt: null, removedAt: null },
    data: { currentStopIndex: to },
  });

  return count === 1;
}

/**
 * Finds the trips that leave their first station in a period.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ from: Date, until: Date }} period
 */
function findTripsByDeparture(db, { from, until }) {
  return db.trip.findMany({
    where: {
      departureAt: { gte: from, lte: until },
      cancelledAt: null,
      removedAt: null,
    },
    orderBy: [{ departureAt: 'asc' }, { id: 'asc' }],
    select: TRIP_WITH_STOPS,
  });
}

/**
 * Finds one trip for the admin.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ id: number } | { serviceDate: Date, train: { number: number } }} where
 */
function findTripForAdmin(db, where) {
  return db.trip.findFirst({
    where: { ...where, removedAt: null },
    select: {
      id: true,
      departureAt: true,
      cancelledAt: true,
      cancelReason: true,
      cancelledBy: { select: { name: true } },
      train: {
        select: {
          number: true,
          nameEn: true,
          stops: {
            orderBy: { stopIndex: 'asc' },
            select: { station: { select: { nameEn: true } } },
          },
        },
      },
    },
  });
}

module.exports = {
  TRIP_WITH_STOPS,
  countSeatsByClass,
  findCancelledIds,
  findTripForAdmin,
  findTripWithCoaches,
  findTripsByDeparture,
  findTripsWithStops,
  insertCoaches,
  insertNewTrips,
  lockTrip,
  markCancelled,
  moveToStop,
};
