/**
 * @typedef {import('@prisma/client').PrismaClient} Prisma
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * Saves that this passenger hears about a free seat now.
 *
 * @param {Tx} tx
 * @param {{ bookingId: number, stopIndex: number, createdAt: Date }} data
 * @returns {Promise<boolean>} false when they already got the message on this journey
 */
async function insertNotice(tx, data) {
  const { count } = await tx.seatNotice.createMany({
    data,
    skipDuplicates: true,
  });

  return count === 1;
}

/**
 * Who has already heard about a free seat on this train?
 *
 * @param {Prisma} db
 * @param {number} tripId
 * @returns {Promise<Set<number>>} the ids of the bookings
 */
async function findNotified(db, tripId) {
  const notices = await db.seatNotice.findMany({
    where: { booking: { tripId } },
    select: { bookingId: true },
  });

  return new Set(notices.map(({ bookingId }) => bookingId));
}

module.exports = { findNotified, insertNotice };
