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

module.exports = { findStops, replaceStops, upsertTrain };
