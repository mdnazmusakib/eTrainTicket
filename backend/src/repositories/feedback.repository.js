const { DETAILS } = require('./booking.repository');

/**
 * @typedef {import('@prisma/client').PrismaClient} Prisma
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * @param {Tx} tx
 * @param {{ bookingId: number, stars?: number, review?: string, complaint?: string, createdAt: Date }} data
 * @returns {Promise<boolean>} false when this booking already has a feedback
 */
async function insertFeedback(tx, data) {
  // "ON CONFLICT DO NOTHING". WHY not create(): a refused row would end the whole
  // transaction with an error that we must then translate.
  const { count } = await tx.feedback.createMany({
    data,
    skipDuplicates: true,
  });

  return count === 1;
}

/**
 * Adds the stars of one passenger to the train of this trip.
 *
 * WHY one statement, and not "read, add, write": two passengers at the same
 * moment would read the same old sum, and one rating would be lost. Here the
 * second one waits for the first one.
 *
 * @param {Tx} tx
 * @param {{ tripId: number, stars: number }} rating
 */
function addRating(tx, { tripId, stars }) {
  return tx.$executeRaw`
    INSERT INTO "TrainRating" AS rating ("trainId", "starsSum", "ratingCount")
    SELECT "trainId", ${stars}::int, 1 FROM "Trip" WHERE id = ${tripId}
    ON CONFLICT ("trainId")
    DO UPDATE SET "starsSum" = rating."starsSum" + ${stars}::int,
                  "ratingCount" = rating."ratingCount" + 1`;
}

/**
 * Finds the ratings of many trains with one question.
 *
 * @param {Prisma} db
 * @param {number[]} trainNumbers
 * @returns {Promise<Map<number, { starsSum: number, ratingCount: number }>>} by train number; trains without ratings are not in it
 */
async function findRatings(db, trainNumbers) {
  const ratings = await db.trainRating.findMany({
    where: { train: { number: { in: trainNumbers } } },
    select: {
      starsSum: true,
      ratingCount: true,
      train: { select: { number: true } },
    },
  });

  return new Map(ratings.map(({ train, ...total }) => [train.number, total]));
}

/**
 * Finds what passengers have said, the newest first.
 *
 * WHY "after this one" and not "page 2": a new feedback would move all rows by
 * one, and page 2 would show a row again.
 *
 * @param {Prisma} db
 * @param {{ onlyComplaints: boolean, trainNumber?: number, afterId?: number, limit: number }} search
 */
function findFeedback(db, { onlyComplaints, trainNumber, afterId, limit }) {
  return db.feedback.findMany({
    where: {
      // For Prisma, undefined means "no condition".
      id: { lt: afterId },
      complaint: onlyComplaints ? { not: null } : undefined,
      booking: trainNumber && { trip: { train: { number: trainNumber } } },
    },
    orderBy: { id: 'desc' },
    take: limit,
    select: {
      id: true,
      stars: true,
      review: true,
      complaint: true,
      createdAt: true,
      booking: { select: DETAILS },
    },
  });
}

module.exports = { addRating, findFeedback, findRatings, insertFeedback };
