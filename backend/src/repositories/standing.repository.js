const { STANDING } = require('../config/business');
const { toPersonKey } = require('../domain/nid');

/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * Finds the coaches in which people can stand, and how full they are, with one
 * query for many journeys. XTRA coaches are not here (BR-21).
 *
 * WHY the maximum, and not the sum: 5 people to Laksam and 5 other people from
 * Laksam are never in the coach together.
 *
 * @param {Db} db
 * @param {{ tripId: number, fromIndex: number, toIndex: number }[]} journeys
 * @returns {Promise<(import('../domain/standing').StandingCoach & { tripId: number })[]>} in the order of the train
 */
function findStandingCoaches(db, journeys) {
  const column = (name) => journeys.map((journey) => journey[name]);

  return db.$queryRaw`
    SELECT coach."tripId", coach.id AS "coachId",
           COALESCE(MAX(standing.used), 0)::int AS used
    FROM unnest(${column('tripId')}::int[], ${column('fromIndex')}::int[],
                ${column('toIndex')}::int[])
           AS journey("tripId", "fromIndex", "toIndex")
    JOIN "Coach" coach ON coach."tripId" = journey."tripId"
    LEFT JOIN "StandingCount" standing
      ON standing."coachId" = coach.id
      AND standing."segmentIndex" >= journey."fromIndex"
      AND standing."segmentIndex" < journey."toIndex"
    WHERE coach."classCode" = ${STANDING.CLASS_CODE}::"CoachClass"
      AND coach."planId" IS NULL AND coach."removedAt" IS NULL
    GROUP BY coach.id
    ORDER BY coach.position`;
}

/**
 * Takes one standing place on every part of the journey. Like the ticket count,
 * checking and adding is one step.
 *
 * WHY generate_series: the parts always come from small to large. Two people who
 * take or give back places at the same moment can then never wait for each other.
 *
 * @param {Tx} tx
 * @param {{ coachId: number, fromIndex: number, toIndex: number }} place
 * @returns {Promise<boolean>} false when the coach is full on one part. Some parts
 *   may be counted then, so the transaction must end with an error.
 */
async function takePlace(tx, { coachId, fromIndex, toIndex }) {
  const changedRows = await tx.$executeRaw`
    INSERT INTO "StandingCount" AS standing ("coachId", "segmentIndex", "used")
    SELECT ${coachId}::int, segment, 1
    FROM generate_series(${fromIndex}::int, ${toIndex}::int - 1) AS segment
    ON CONFLICT ("coachId", "segmentIndex")
    DO UPDATE SET "used" = standing."used" + 1
    WHERE standing."used" < ${STANDING.MAX_PER_COACH}`;

  return changedRows === toIndex - fromIndex;
}

/**
 * Gives back the place of a booking. The locks come in the same order as in
 * takePlace.
 *
 * @param {Tx} tx
 * @param {{ id: number, fromStopIndex: number, toStopIndex: number }} booking
 */
function returnPlace(tx, { id, fromStopIndex, toStopIndex }) {
  return tx.$executeRaw`
    WITH place AS (
      SELECT standing."coachId", standing."segmentIndex"
      FROM "StandingCount" standing
      JOIN "BookingSeat" ticket ON ticket."coachId" = standing."coachId"
      WHERE ticket."bookingId" = ${id}
        AND standing."segmentIndex" >= ${fromStopIndex}
        AND standing."segmentIndex" < ${toStopIndex}
      ORDER BY standing."segmentIndex"
      FOR UPDATE OF standing
    )
    UPDATE "StandingCount" standing
    SET "used" = standing."used" - 1
    FROM place
    WHERE standing."coachId" = place."coachId"
      AND standing."segmentIndex" = place."segmentIndex"`;
}

/**
 * Remembers that this person has a standing ticket on this trip.
 *
 * @param {Tx} tx
 * @param {{ tripId: number, nid: string }} passenger
 * @returns {Promise<boolean>} false when the person has one already
 */
async function addPassenger(tx, { tripId, nid }) {
  const { count } = await tx.standingPassenger.createMany({
    data: [{ tripId, nid: toPersonKey(nid) }],
    skipDuplicates: true,
  });

  return count === 1;
}

/**
 * @param {Tx} tx
 * @param {{ tripId: number, nid: string }} passenger
 */
function removePassenger(tx, { tripId, nid }) {
  return tx.standingPassenger.delete({
    where: { tripId_nid: { tripId, nid: toPersonKey(nid) } },
  });
}

module.exports = {
  addPassenger,
  findStandingCoaches,
  removePassenger,
  returnPlace,
  takePlace,
};
