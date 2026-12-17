/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * Lets only one organizer at a time create a holiday train, so two never get the
 * same number.
 *
 * WHY the whole table: the row of the new train does not exist yet, so there is
 * no row to lock. Reading goes on. Only the organizer writes here, so it is cheap.
 *
 * @param {Tx} tx
 * @returns {Promise<number | null>} the highest number until now
 */
async function lockAndFindLastNumber(tx) {
  await tx.$executeRaw`LOCK TABLE "HolidayTrain" IN SHARE ROW EXCLUSIVE MODE`;
  const { _max: highest } = await tx.train.aggregate({
    where: { isSpecial: true },
    _max: { number: true },
  });

  return highest.number;
}

/**
 * @param {Tx} tx
 * @param {{ number: number, nameEn: string, nameBn: string, isNightComputed: boolean }} train
 * @param {object[]} stops rows of TrainStop without trainId
 * @param {{ firstDate: Date, lastDate: Date, createdAt: Date, coaches: { classCode: string, count: number }[] }} holiday
 * @returns {Promise<number>} the id of the train
 */
async function insertHolidayTrain(tx, train, stops, { coaches, ...holiday }) {
  const { id } = await tx.train.create({
    data: {
      ...train,
      isSpecial: true,
      stops: { create: stops },
      holiday: { create: { ...holiday, coaches: { create: coaches } } },
    },
    select: { id: true },
  });

  return id;
}

/**
 * Finds the holiday trains that leave on this date, and keeps them as they are
 * until the end of the transaction.
 *
 * WHY "FOR SHARE" in the question itself: if the organizer is just ending a train,
 * this waits, looks at the row again, and then leaves the train out.
 *
 * @param {Tx} tx
 * @param {Date} date
 * @returns {Promise<{ id: number, departMin: number, coaches: { classCode: string, count: number }[] }[]>}
 */
async function lockRunningOn(tx, date) {
  const rows = await tx.$queryRaw`
    SELECT "trainId" FROM "HolidayTrain"
    WHERE "removedAt" IS NULL AND ${date} BETWEEN "firstDate" AND "lastDate"
    ORDER BY "trainId" FOR SHARE`;
  const trains = await tx.holidayTrain.findMany({
    where: { trainId: { in: rows.map(({ trainId }) => trainId) } },
    orderBy: { trainId: 'asc' },
    select: {
      trainId: true,
      coaches: { select: { classCode: true, count: true } },
      train: {
        select: {
          stops: { where: { stopIndex: 0 }, select: { departMin: true } },
        },
      },
    },
  });

  return trains.map(({ trainId, coaches, train }) => ({
    id: trainId,
    departMin: train.stops[0].departMin,
    coaches,
  }));
}

/**
 * Ends a holiday train. The first end stays. The job that creates trips must
 * finish before, and sees the end after.
 *
 * @param {Tx} tx
 * @param {number} number
 * @param {Date} now
 * @returns {Promise<number | null>} the id of the train, or null when there is no such holiday train
 */
async function endHolidayTrain(tx, number, now) {
  const [row] = await tx.$queryRaw`
    UPDATE "HolidayTrain" holiday
    SET "removedAt" = COALESCE(holiday."removedAt", ${now})
    FROM "Train" train
    WHERE train.id = holiday."trainId" AND train.number = ${number}
    RETURNING holiday."trainId"`;

  return row?.trainId ?? null;
}

/**
 * Locks all days of a train that can still be removed. A buyer who wants a seat
 * on one of them waits until the end of the transaction.
 *
 * @param {Tx} tx
 * @param {number} trainId
 * @param {Date} now
 * @returns {Promise<number[]>} ids of trips
 */
async function lockTrips(tx, trainId, now) {
  const trips = await tx.$queryRaw`
    SELECT id FROM "Trip"
    WHERE "trainId" = ${trainId} AND "removedAt" IS NULL
      AND "cancelledAt" IS NULL AND "departureAt" > ${now}
    ORDER BY id FOR UPDATE`;

  return trips.map(({ id }) => id);
}

/**
 * Removes the days on which nobody has a seat or a standing ticket. Call it after lockTrips.
 *
 * @param {Tx} tx
 * @param {number[]} tripIds
 * @param {Date} now
 * @returns {Promise<number[]>} ids of the removed trips
 */
async function removeEmptyTrips(tx, tripIds, now) {
  const removed = await tx.trip.updateManyAndReturn({
    where: {
      id: { in: tripIds },
      coaches: { none: { reservations: { some: {} } } },
      standing: { none: {} },
    },
    data: { removedAt: now },
    select: { id: true },
  });

  return removed.map(({ id }) => id);
}

/** A holiday train that people can still see: its period is not over, and it has not ended, or has a day with passengers. */
const isCurrent = ({ today, now }) => ({
  lastDate: { gte: today },
  OR: [
    { removedAt: null },
    {
      train: {
        trips: {
          some: {
            removedAt: null,
            cancelledAt: null,
            departureAt: { gt: now },
          },
        },
      },
    },
  ],
});

/**
 * @param {Db} db
 * @param {{ today: Date, now: Date }} time
 * @returns {Promise<{ number: number, nameEn: string, nameBn: string }[]>} sorted by number
 */
function findCurrentNames(db, time) {
  return db.train.findMany({
    where: { holiday: isCurrent(time) },
    orderBy: { number: 'asc' },
    select: { number: true, nameEn: true, nameBn: true },
  });
}

/**
 * The period of one holiday train, if people can still see it.
 *
 * @param {Db} db
 * @param {number} number
 * @param {{ today: Date, now: Date }} time
 * @returns {Promise<{ firstDate: Date, lastDate: Date } | null>}
 */
function findCurrentPeriod(db, number, time) {
  return db.holidayTrain.findFirst({
    where: { train: { number }, ...isCurrent(time) },
    select: { firstDate: true, lastDate: true },
  });
}

/**
 * Everything that the organizer sees of the current holiday trains.
 *
 * @param {Db} db
 * @param {{ today: Date, now: Date }} time
 */
function findCurrent(db, time) {
  return db.holidayTrain.findMany({
    where: isCurrent(time),
    orderBy: [{ firstDate: 'asc' }, { trainId: 'asc' }],
    select: {
      firstDate: true,
      lastDate: true,
      removedAt: true,
      coaches: {
        orderBy: { classCode: 'asc' },
        select: { classCode: true, count: true },
      },
      train: {
        select: {
          number: true,
          nameEn: true,
          stops: {
            orderBy: { stopIndex: 'asc' },
            select: { departMin: true, station: { select: { nameEn: true } } },
          },
          // Only days on which somebody has a seat.
          trips: {
            where: {
              removedAt: null,
              cancelledAt: null,
              departureAt: { gt: time.now },
              coaches: { some: { reservations: { some: {} } } },
            },
            orderBy: { serviceDate: 'asc' },
            select: { serviceDate: true },
          },
        },
      },
    },
  });
}

module.exports = {
  endHolidayTrain,
  findCurrent,
  findCurrentNames,
  findCurrentPeriod,
  insertHolidayTrain,
  lockAndFindLastNumber,
  lockRunningOn,
  lockTrips,
  removeEmptyTrips,
};
