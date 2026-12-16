const { MAX_TICKETS_PER_DAY } = require('../config/business');
const { toPersonKey } = require('../domain/nid');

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
 * Adds tickets to the day of one person (R4, BR-08). The website and the counter
 * use the same row, so there is only one limit.
 *
 * @param {Tx} tx
 * @param {{ nid: string, purchaseDate: Date }} day
 * @param {number} amount at most MAX_TICKETS_PER_DAY
 * @returns {Promise<boolean>} false when it would be too many; then nothing changes
 */
async function addTickets(tx, { nid, purchaseDate }, amount) {
  const changedRows = await tx.$executeRaw`
    INSERT INTO "DailyTicketCount" AS day ("nid", "purchaseDate", "count")
    VALUES (${toPersonKey(nid)}, ${purchaseDate}::date, ${amount})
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
    where: { nid_purchaseDate: { nid: toPersonKey(nid), purchaseDate } },
    data: { count: { decrement: amount } },
  });
}

/**
 * @param {Db} db
 * @param {{ nid: string, purchaseDate: Date }} day
 * @returns {Promise<number>}
 */
async function countTickets(db, { nid, purchaseDate }) {
  const day = await db.dailyTicketCount.findUnique({
    where: { nid_purchaseDate: { nid: toPersonKey(nid), purchaseDate } },
    select: { count: true },
  });

  return day?.count ?? 0;
}

/**
 * @param {Db} db
 * @param {{ userId: number, purchaseDate: Date }} day
 * @returns {Promise<number>} also what the counter has sold to the NID of this user
 */
async function countUserTickets(db, { userId, purchaseDate }) {
  const { nid } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { nid: true },
  });

  return countTickets(db, { nid, purchaseDate });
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
  { tripId, classCode, isExtra, boardingStopIndex },
  total,
  amount,
) {
  // The WHERE below does not check a new row, so this question comes first.
  if (amount > total) {
    return false;
  }
  const changedRows = await tx.$executeRaw`
    INSERT INTO "QuotaAllocation" AS quota
      ("tripId", "classCode", "isExtra", "boardingStopIndex", "total", "used")
    VALUES
      (${tripId}, ${classCode}::"CoachClass", ${isExtra}, ${boardingStopIndex}, ${total}, ${amount})
    ON CONFLICT ("tripId", "classCode", "isExtra", "boardingStopIndex")
    DO UPDATE SET "used" = quota."used" + ${amount}, "total" = ${total}
    WHERE quota."used" + ${amount} <= ${total}`;

  return changedRows === 1;
}

/**
 * Like takeQuota, for a booking that had these seats before. So the row exists.
 *
 * @param {Tx} tx
 * @param {QuotaKey} key
 * @param {number} amount
 * @returns {Promise<boolean>} false when there are not enough; then nothing changes
 */
async function takeQuotaAgain(tx, key, amount) {
  const { total } = await tx.quotaAllocation.findUniqueOrThrow({
    where: { tripId_classCode_isExtra_boardingStopIndex: key },
    select: { total: true },
  });

  return takeQuota(tx, key, total, amount);
}

/**
 * @param {Tx} tx
 * @param {QuotaKey} key
 * @param {number} amount
 */
function returnQuota(tx, key, amount) {
  return tx.quotaAllocation.update({
    where: { tripId_classCode_isExtra_boardingStopIndex: key },
    data: { used: { decrement: amount } },
  });
}

/**
 * Counts how many seats of each station quota are used.
 *
 * WHY not the counter: for a moment, it still has the holds that are over. This
 * number is only shown. The counter decides, after old holds are ended.
 *
 * @param {Db} db
 * @param {number[]} tripIds
 * @param {Date} now
 * @returns {Promise<(QuotaKey & { used: number })[]>} only stations with bookings
 */
function findUsedQuotas(db, tripIds, now) {
  return db.$queryRaw`
    SELECT booking."tripId", booking."classCode"::text, booking."isExtra",
           booking."fromStopIndex" AS "boardingStopIndex",
           COUNT(*)::int AS used
    FROM "Booking" booking
    JOIN "BookingSeat" seat ON seat."bookingId" = booking.id
    WHERE booking."tripId" = ANY(${tripIds})
      AND booking."usesQuota"
      AND (booking.status = 'CONFIRMED' OR
           (booking.status IN ('HELD', 'PENDING_PAYMENT')
             AND booking."expiresAt" > ${now}))
    GROUP BY booking."tripId", booking."classCode", booking."isExtra",
             booking."fromStopIndex"`;
}

module.exports = {
  addTickets,
  countTickets,
  countUserTickets,
  findUsedQuotas,
  removeTickets,
  returnQuota,
  takeQuota,
  takeQuotaAgain,
};
