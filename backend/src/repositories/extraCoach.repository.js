/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/** The plans that have not ended and touch this period. */
const inPeriod = ({ firstDate, lastDate }) => ({
  removedAt: null,
  firstDate: { lte: lastDate },
  lastDate: { gte: firstDate },
});

/**
 * @param {Tx} tx
 * @param {{ trainId: number, classCode: string, coachCount: number, firstDate: Date, lastDate: Date, createdAt: Date }} plan
 */
function insertPlan(tx, plan) {
  return tx.extraCoachPlan.create({ data: plan });
}

/**
 * @param {Db} db
 * @param {{ trainId?: number, firstDate: Date, lastDate: Date }} search without trainId, of all trains
 * @returns {Promise<import('@prisma/client').ExtraCoachPlan[]>} the oldest first
 */
function findPlans(db, { trainId, ...period }) {
  return db.extraCoachPlan.findMany({
    // For Prisma, undefined means "no condition".
    where: { trainId, ...inPeriod(period) },
    orderBy: { id: 'asc' },
  });
}

/** @param {Db} db @param {number} id */
function findPlan(db, id) {
  return db.extraCoachPlan.findUnique({ where: { id } });
}

/**
 * Ends a plan. The first end stays.
 *
 * @param {Tx} tx
 * @param {number} id
 * @param {Date} now
 */
function endPlan(tx, id, now) {
  return tx.extraCoachPlan.updateMany({
    where: { id, removedAt: null },
    data: { removedAt: now },
  });
}

/**
 * Finds the trips of a train in a period, with all coaches that are on them now.
 *
 * @param {Tx} tx
 * @param {{ trainId: number, firstDate: Date, lastDate: Date }} search
 */
function findTripsInPeriod(tx, { trainId, firstDate, lastDate }) {
  return tx.trip.findMany({
    where: { trainId, serviceDate: { gte: firstDate, lte: lastDate } },
    orderBy: { serviceDate: 'asc' },
    select: {
      id: true,
      serviceDate: true,
      departureAt: true,
      cancelledAt: true,
      coaches: {
        where: { removedAt: null },
        select: { code: true, planId: true },
      },
    },
  });
}

/**
 * Locks the coaches of a plan on all trains that have not left. A buyer who
 * wants one of them waits until the end of the transaction.
 *
 * @param {Tx} tx
 * @param {number} planId
 * @param {Date} now
 * @returns {Promise<{ id: number, tripId: number }[]>}
 */
function lockPlanCoaches(tx, planId, now) {
  // ORDER BY: the same order as in a hold, so there is no deadlock.
  return tx.$queryRaw`
    SELECT coach.id, coach."tripId"
    FROM "Coach" coach JOIN "Trip" trip ON trip.id = coach."tripId"
    WHERE coach."planId" = ${planId} AND coach."removedAt" IS NULL
      AND trip."departureAt" > ${now}
    ORDER BY coach.id FOR UPDATE OF coach`;
}

/**
 * Removes the coaches in which nobody has a seat. Call it after lockPlanCoaches.
 *
 * @param {Tx} tx
 * @param {number[]} coachIds
 * @param {Date} now
 * @returns {Promise<{ id: number, tripId: number }[]>} the removed ones
 */
function removeEmptyCoaches(tx, coachIds, now) {
  return tx.coach.updateManyAndReturn({
    where: { id: { in: coachIds }, reservations: { none: {} } },
    data: { removedAt: now },
    select: { id: true, tripId: true },
  });
}

/**
 * Finds the plans that the organizer still needs to see: their last day is not
 * over, and they have not ended or have a coach that could not be removed.
 *
 * @param {Db} db
 * @param {{ today: Date, now: Date }} time
 */
function findCurrentPlans(db, { today, now }) {
  const onTheTrain = { removedAt: null, trip: { departureAt: { gt: now } } };

  return db.extraCoachPlan.findMany({
    where: {
      lastDate: { gte: today },
      OR: [{ removedAt: null }, { coaches: { some: onTheTrain } }],
    },
    orderBy: [{ firstDate: 'asc' }, { id: 'asc' }],
    include: {
      train: { select: { number: true, nameEn: true } },
      coaches: {
        where: onTheTrain,
        orderBy: [{ trip: { serviceDate: 'asc' } }, { position: 'asc' }],
        select: {
          code: true,
          trip: { select: { serviceDate: true } },
          // One is enough to know that somebody has a seat.
          reservations: { take: 1, select: { coachId: true } },
        },
      },
    },
  });
}

module.exports = {
  endPlan,
  findCurrentPlans,
  findPlan,
  findPlans,
  findTripsInPeriod,
  insertPlan,
  lockPlanCoaches,
  removeEmptyCoaches,
};
