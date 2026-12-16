const { STANDING } = require('../config/business');

/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {import('@prisma/client').SeatUpgrade} SeatUpgrade
 */

/**
 * The coaches in which a standing passenger can get a seat: SHOVAN, but no XTRA
 * coaches (BR-07, BR-22).
 *
 * @param {Db} db
 * @param {number} tripId
 * @returns {Promise<number[]>}
 */
async function findCoachIds(db, tripId) {
  const coaches = await db.coach.findMany({
    where: {
      tripId,
      classCode: STANDING.CLASS_CODE,
      planId: null,
      removedAt: null,
    },
    select: { id: true },
  });

  return coaches.map(({ id }) => id);
}

/**
 * Finds a seat that nobody has on this part of the route (R8.5): it was never
 * booked, or its passenger has left the train.
 *
 * WHY the own coach first: the passenger does not have to walk through the train.
 *
 * @param {Db} db
 * @param {{ tripId: number, fromIndex: number, toIndex: number, ownCoachId: number }} search
 * @returns {Promise<{ coachId: number, coachCode: string, seatNumber: number } | null>}
 */
async function findFreeSeat(db, { tripId, fromIndex, toIndex, ownCoachId }) {
  const [seat] = await db.$queryRaw`
    SELECT coach.id AS "coachId", coach.code AS "coachCode",
           seat AS "seatNumber"
    FROM "Coach" coach
    CROSS JOIN generate_series(1, coach."seatCount") AS seat
    WHERE coach."tripId" = ${tripId}
      AND coach."classCode" = ${STANDING.CLASS_CODE}::"CoachClass"
      AND coach."planId" IS NULL AND coach."removedAt" IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "SeatReservation" taken
        WHERE taken."coachId" = coach.id AND taken."seatNumber" = seat
          AND taken."segmentIndex" >= ${fromIndex}
          AND taken."segmentIndex" < ${toIndex}
      )
    ORDER BY coach.id <> ${ownCoachId}, coach.position, seat
    LIMIT 1`;

  return seat ?? null;
}

/**
 * Finds the paid standing tickets of a trip, and keeps the bookings until the end
 * of the transaction.
 *
 * WHY the lock: the emails point to these bookings, so the database would lock them
 * later, after the trip. Everybody else locks the booking first. With two different
 * orders, both could wait forever.
 *
 * @param {Tx} tx
 * @param {number} tripId
 * @returns {Promise<number[]>}
 */
async function lockStandingBookings(tx, tripId) {
  const bookings = await tx.$queryRaw`
    SELECT id FROM "Booking"
    WHERE "tripId" = ${tripId} AND "isStanding" AND status = 'CONFIRMED'
    ORDER BY id FOR KEY SHARE`;

  return bookings.map(({ id }) => id);
}

/** @param {Tx} tx @param {Omit<SeatUpgrade, 'id' | 'endedAt' | 'doneById'>} data */
function insertUpgrade(tx, data) {
  return tx.seatUpgrade.create({ data });
}

/** @param {Tx} tx @param {number} id @param {Partial<SeatUpgrade>} data */
function updateUpgrade(tx, id, data) {
  return tx.seatUpgrade.update({ where: { id }, data });
}

/** @param {Db} db @param {number} id */
function findById(db, id) {
  return db.seatUpgrade.findUniqueOrThrow({ where: { id } });
}

/** @param {Db} db @param {number} bookingId @returns {Promise<SeatUpgrade | null>} */
function findNewest(db, bookingId) {
  return db.seatUpgrade.findFirst({
    where: { bookingId },
    orderBy: { id: 'desc' },
  });
}

/**
 * @param {Db} db
 * @param {Date} now
 * @param {number} [tripId] without it, of all trips
 * @returns {Promise<{ id: number, bookingId: number }[]>}
 */
function findOverdue(db, now, tripId) {
  return db.seatUpgrade.findMany({
    // For Prisma, undefined means "no condition".
    where: { status: 'HELD', expiresAt: { lte: now }, booking: { tripId } },
    orderBy: { id: 'asc' },
    select: { id: true, bookingId: true },
  });
}

/**
 * The standing ticket becomes a ticket for this seat. The PNR stays.
 *
 * @param {Tx} tx
 * @param {number} bookingId
 * @param {{ coachId: number, seatNumber: number }} seat
 */
function giveSeat(tx, bookingId, { coachId, seatNumber }) {
  return tx.booking.update({
    where: { id: bookingId },
    data: {
      isStanding: false,
      seats: { updateMany: { where: {}, data: { coachId, seatNumber } } },
    },
    select: { id: true },
  });
}

/**
 * The changes for which this TTE has taken cash in a period, the newest first.
 *
 * @param {Db} db
 * @param {number} doneById
 * @param {{ from: Date, until: Date }} period "until" does not belong to it
 */
function findDoneBy(db, doneById, { from, until }) {
  return db.seatUpgrade.findMany({
    where: { doneById, endedAt: { gte: from, lt: until } },
    orderBy: { id: 'desc' },
    select: {
      id: true,
      pricePaisa: true,
      endedAt: true,
      seatNumber: true,
      coach: { select: { code: true } },
      booking: {
        select: {
          trip: {
            select: { train: { select: { number: true, nameEn: true } } },
          },
        },
      },
    },
  });
}

module.exports = {
  findById,
  findCoachIds,
  findDoneBy,
  findFreeSeat,
  findNewest,
  findOverdue,
  giveSeat,
  insertUpgrade,
  lockStandingBookings,
  updateUpgrade,
};
