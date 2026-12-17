const { createPrismaClient } = require('../../src/lib/prisma');

/**
 * Returns the test database address, or refuses.
 *
 * WHY the name check: integration tests delete rows. If someone pastes the
 * development address here by mistake, the tests must stop, not empty it.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {string}
 */
function getTestDatabaseUrl(env) {
  const url = env.DATABASE_URL_TEST;

  if (!url) {
    throw new Error(
      'DATABASE_URL_TEST is missing. Add it to backend/.env (see .env.example).',
    );
  }

  // The message never includes the address, because it contains a password.
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error(
      'DATABASE_URL_TEST must point to a database whose name ends in _test.',
    );
  }

  return url;
}

/** @returns {import('@prisma/client').PrismaClient} a client for the test database only */
function createTestClient() {
  return createPrismaClient(getTestDatabaseUrl(process.env));
}

/**
 * Deletes all bookings with their seats, the counters, and the SMS. Users and trips with
 * bookings cannot be deleted, so call this first.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 */
async function clearBookings(prisma) {
  // WHY: a customer of the counter has no account. So this SMS does not go away
  // together with the users, and the next test file would find it.
  await prisma.smsLog.deleteMany();
  await prisma.feedback.deleteMany();
  await prisma.trainRating.deleteMany();
  // A booking with money cannot be deleted, so the money goes first.
  await prisma.refund.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.dailyTicketCount.deleteMany();
  await prisma.quotaAllocation.deleteMany();
  await prisma.standingCount.deleteMany();
  await prisma.standingPassenger.deleteMany();
}

/**
 * Empties the tables of trains, trips and bookings. Coaches are removed together
 * with their trip, and stops together with their train.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 */
async function clearReferenceData(prisma) {
  await clearBookings(prisma);
  await prisma.trip.deleteMany();
  await prisma.train.deleteMany();
  await prisma.station.deleteMany();
}

module.exports = {
  clearBookings,
  clearReferenceData,
  createTestClient,
  getTestDatabaseUrl,
};
