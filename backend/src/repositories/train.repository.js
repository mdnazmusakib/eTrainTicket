/**
 * @typedef {object} TrainRow
 * @property {number} number
 * @property {string} nameEn
 * @property {string} nameBn
 * @property {number | null} offDay
 * @property {boolean} isNightComputed
 */

/**
 * @typedef {object} TrainStopRow
 * @property {number} trainId
 * @property {number} stopIndex
 * @property {number} stationId
 * @property {number} km
 * @property {number | null} arriveMin
 * @property {number | null} arriveDayOffset
 * @property {number | null} departMin
 * @property {number | null} departDayOffset
 */

/**
 * Adds a train, or updates the one with the same number. The caller passes no
 * isNightOverride, so the organizer's choice stays as it is (BR-16).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} db
 * @param {TrainRow} train
 * @returns {Promise<number>} the train's database id
 */
async function upsertTrain(db, train) {
  const { id } = await db.train.upsert({
    where: { number: train.number },
    create: train,
    update: train,
    select: { id: true },
  });

  return id;
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} db
 * @param {number[]} trainIds
 * @returns {Promise<TrainStopRow[]>} ordered by train, then by position on the route
 */
function findStops(db, trainIds) {
  return db.trainStop.findMany({
    where: { trainId: { in: trainIds } },
    orderBy: [{ trainId: 'asc' }, { stopIndex: 'asc' }],
    omit: { id: true },
  });
}

/**
 * Deletes all stops of these trains and writes the new ones. Call it inside a
 * transaction, or a failure in between leaves trains without stops.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number[]} trainIds
 * @param {TrainStopRow[]} stops
 * @returns {Promise<void>}
 */
async function replaceStops(tx, trainIds, stops) {
  await tx.trainStop.deleteMany({ where: { trainId: { in: trainIds } } });
  await tx.trainStop.createMany({ data: stops });
}

/**
 * Finds what trip generation needs to know about every regular train. Special
 * trains are left out: an organizer plans their trips (BR-10).
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @returns {Promise<{ id: number, offDay: number | null, isNightComputed: boolean, isNightOverride: boolean | null, departMin: number }[]>}
 *   always in the same order
 */
async function findRegularTrains(db) {
  const trains = await db.train.findMany({
    where: { isSpecial: false },
    // WHY a fixed order: two runs at the same moment then insert in the same
    // order, so one waits for the other and they can never block each other.
    orderBy: { id: 'asc' },
    select: {
      id: true,
      offDay: true,
      isNightComputed: true,
      isNightOverride: true,
      stops: { where: { stopIndex: 0 }, select: { departMin: true } },
    },
  });

  return trains.map(({ stops: [origin], ...train }) => ({
    ...train,
    departMin: origin.departMin,
  }));
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @returns {Promise<{ number: number, nameEn: string, nameBn: string }[]>} sorted by number
 */
function findTrains(db) {
  return db.train.findMany({
    orderBy: { number: 'asc' },
    select: { number: true, nameEn: true, nameBn: true },
  });
}

/**
 * Finds one train with its stops in route order.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} number
 */
function findTimetable(db, number) {
  return db.train.findUnique({
    where: { number },
    select: {
      number: true,
      nameEn: true,
      nameBn: true,
      offDay: true,
      stops: {
        orderBy: { stopIndex: 'asc' },
        select: {
          km: true,
          arriveMin: true,
          arriveDayOffset: true,
          departMin: true,
          departDayOffset: true,
          station: { select: { code: true, nameEn: true, nameBn: true } },
        },
      },
    },
  });
}

module.exports = {
  findRegularTrains,
  findStops,
  findTimetable,
  findTrains,
  replaceStops,
  upsertTrain,
};
