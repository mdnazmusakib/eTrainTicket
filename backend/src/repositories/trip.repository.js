/**
 * Adds the trips that do not exist yet, and returns only the new ones.
 *
 * WHY skipDuplicates: the unique constraint (trainId, serviceDate) decides what
 * is new. Asking first ("does it exist?") is unsafe, because another run can
 * add the same trip between the question and the insert.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ trainId: number, serviceDate: Date, departureAt: Date }[]} trips
 * @returns {Promise<{ id: number, trainId: number }[]>}
 */
function insertNewTrips(tx, trips) {
  return tx.trip.createManyAndReturn({
    data: trips,
    skipDuplicates: true,
    select: { id: true, trainId: true },
  });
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

module.exports = { insertCoaches, insertNewTrips };
