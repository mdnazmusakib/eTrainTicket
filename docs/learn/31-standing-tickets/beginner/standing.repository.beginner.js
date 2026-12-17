// BEGINNER VERSION. It is only for learning, and the app does not use it.
//
// It has no own tables: it counts the bookings each time. It is easy to read, but:
// 1. Ten people at the same moment all count "0", and all get a place.
// 2. The same person can buy online and at the counter at the same moment.
// 3. It does not know that 13 and 17 digits can be the same NID.
// 4. The database has no guard, so one bug is enough for a 6th person.
// 5. The search asks the database very often: once for each part of each coach.
const { STANDING } = require('../../../../backend/src/config/business');

/** How many people stand in each coach, on the fullest part of the journey. */
async function findStandingCoaches(db, journeys) {
  const rows = [];
  for (const { tripId, fromIndex, toIndex } of journeys) {
    const coaches = await db.coach.findMany({
      where: {
        tripId,
        classCode: STANDING.CLASS_CODE,
        planId: null,
        removedAt: null,
      },
      orderBy: { position: 'asc' },
    });
    for (const coach of coaches) {
      let used = 0;
      for (let segment = fromIndex; segment < toIndex; segment += 1) {
        const count = await db.bookingSeat.count({
          where: {
            coachId: coach.id,
            seatNumber: null,
            booking: {
              status: { in: ['HELD', 'PENDING_PAYMENT', 'CONFIRMED'] },
              fromStopIndex: { lte: segment },
              toStopIndex: { gt: segment },
            },
          },
        });
        used = Math.max(used, count);
      }
      rows.push({ tripId, coachId: coach.id, used });
    }
  }
  return rows;
}

async function takePlace(tx, { coachId, fromIndex, toIndex }) {
  const { tripId } = await tx.coach.findUnique({ where: { id: coachId } });
  const coaches = await findStandingCoaches(tx, [
    { tripId, fromIndex, toIndex },
  ]);
  return coaches.find((coach) => coach.coachId === coachId).used < 5;
}

async function addPassenger(tx, { tripId, nid }) {
  const other = await tx.booking.findFirst({
    where: {
      tripId,
      isStanding: true,
      status: { in: ['HELD', 'PENDING_PAYMENT', 'CONFIRMED'] },
      OR: [{ user: { nid } }, { customerNid: nid }],
    },
  });
  return other === null;
}

/** Nothing to do: the status of the booking is enough. */
async function returnPlace() {}
async function removePassenger() {}

module.exports = {
  addPassenger,
  findStandingCoaches,
  removePassenger,
  returnPlace,
  takePlace,
};
