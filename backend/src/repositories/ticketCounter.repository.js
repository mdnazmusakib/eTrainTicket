const { MAX_TICKETS_PER_DAY } = require('../config/business');

/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {{ tripId: number, classCode: string, boardingStopIndex: number }} QuotaKey
 */

// WHY counters, and not "count the rows first": two requests that count at the
// same moment see the same number, and both think there is room. Here, checking
// and adding is one step. The second request waits for the first one, and then
// PostgreSQL checks the WHERE again with the new number.
//
// WHY the WHERE, when a CHECK protects the table too: a broken CHECK ends the
// whole transaction with an error. This way we get a friendly "no" instead.

/**
 * Adds tickets to the day of one person (R4, BR-08).
 *
 * @param {Tx} tx
 * @param {{ nid: string, purchaseDate: Date }} day
 * @param {number} amount at most MAX_TICKETS_PER_DAY
 * @returns {Promise<boolean>} false when it would be too many; then nothing changes
 */
async function addTickets(tx, { nid, purchaseDate }, amount) {
  const changedRows = await tx.$executeRaw`
    INSERT INTO "DailyTicketCount" AS day ("nid", "purchaseDate", "count")
    VALUES (${nid}, ${purchaseDate}::date, ${amount})
    ON CONFLICT ("nid", "purchaseDate")
    DO UPDATE SET "count" = day."count" + ${amount}
    WHERE day."count" + ${amount} <= ${MAX_TICKETS_PER_DAY}`;

  return changedRows === 1;
}

/**
 * @param {Tx} tx
 * @param {{ nid: string, purchaseDate: Date }} day
 * @param {number} amount
 */
function removeTickets(tx, { nid, purchaseDate }, amount) {
  return tx.dailyTicketCount.update({
    where: { nid_purchaseDate: { nid, purchaseDate } },
    data: { count: { decrement: amount } },
  });
}

/**
 * @param {Db} db
 * @param {{ userId: number, purchaseDate: Date }} day
 * @returns {Promise<number>}
 */
async function countTickets(db, { userId, purchaseDate }) {
  const [row] = await db.$queryRaw`
    SELECT day."count" FROM "DailyTicketCount" day
    JOIN "User" ON "User".nid = day.nid
    WHERE "User".id = ${userId} AND day."purchaseDate" = ${purchaseDate}::date`;

  return row?.count ?? 0;
}

/**
 * Takes seats from the quota of one station (R7.8, BR-18). The first booking
 * creates the row.
 *
 * @param {Tx} tx
 * @param {QuotaKey} key
 * @param {number} total all seats of this station
 * @param {number} amount
 * @returns {Promise<boolean>} false when there are not enough; then nothing changes
 */
async function takeQuota(
  tx,
  { tripId, classCode, boardingStopIndex },
  total,
  amount,
) {
  // The WHERE below does not check a new row, so this question comes first.
  if (amount > total) {
    return false;
  }
  const changedRows = await tx.$executeRaw`
    INSERT INTO "QuotaAllocation" AS quota
      ("tripId", "classCode", "boardingStopIndex", "total", "used")
    VALUES
      (${tripId}, ${classCode}::"CoachClass", ${boardingStopIndex}, ${total}, ${amount})
    ON CONFLICT ("tripId", "classCode", "boardingStopIndex")
    DO UPDATE SET "used" = quota."used" + ${amount}
    WHERE quota."used" + ${amount} <= quota."total"`;

  return changedRows === 1;
}

/**
 * @param {Tx} tx
 * @param {QuotaKey} key
 * @param {number} amount
 */
function returnQuota(tx, key, amount) {
  return tx.quotaAllocation.update({
    where: { tripId_classCode_boardingStopIndex: key },
    data: { used: { decrement: amount } },
  });
}

/**
 * @param {Db} db
 * @param {number[]} tripIds
 * @returns {Promise<(QuotaKey & { used: number })[]>} only stations with bookings
 */
function findUsedQuotas(db, tripIds) {
  return db.quotaAllocation.findMany({
    where: { tripId: { in: tripIds } },
    omit: { total: true },
  });
}

module.exports = {
  addTickets,
  countTickets,
  findUsedQuotas,
  removeTickets,
  returnQuota,
  takeQuota,
};
