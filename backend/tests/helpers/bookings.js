const { randomUUID } = require('node:crypto');

const { createPnr } = require('../../src/lib/pnr');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const { clearReferenceData } = require('./testDatabase');
const { FIVE_TRAINS } = require('./testTrains');
const { insertUser } = require('./testUsers');

const stations = require('../../../data/stations.json');

/** Monday 14 December 2026, 12:00 in Dhaka. */
const NOON = new Date('2026-12-14T06:00:00Z');
/** Less than 48 hours away: every journey is on sale. */
const TOMORROW = '2026-12-15';
/** More than 48 hours away: every station has its own seats. */
const IN_SIX_DAYS = '2026-12-20';

/**
 * Fills the test database with 5 trains, their trips, and no users.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 */
async function prepareTrips(prisma) {
  await clearReferenceData(prisma);
  await prisma.user.deleteMany();
  await seedReferenceData(prisma, { stations, trains: FIVE_TRAINS });
  // One day before, so the night train of yesterday exists too.
  await generateTrips(prisma, new Date('2026-12-13T06:00:00Z'), 12);
}

/**
 * Adds fictional users who may book.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {number} count
 */
function insertPassengers(prisma, count) {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      insertUser(prisma, {
        name: 'Test Passenger',
        email: `passenger${index}@example.com`,
        phone: `017000000${String(index).padStart(2, '0')}`,
        nid: `50000000${String(index).padStart(2, '0')}`,
      }),
    ),
  );
}

/**
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {number} number train number
 * @param {string} day for example "2026-12-15"
 * @param {string} classCode
 * @returns {Promise<{ tripId: number, coaches: { id: number, code: string }[] }>}
 */
async function findCoaches(prisma, number, day, classCode) {
  const trip = await prisma.trip.findFirstOrThrow({
    where: { train: { number }, serviceDate: new Date(`${day}T00:00:00Z`) },
    include: {
      coaches: { where: { classCode }, orderBy: { position: 'asc' } },
    },
  });

  return { tripId: trip.id, coaches: trip.coaches };
}

/**
 * Makes a booking paid, without the payment page. Every paid booking needs a PNR
 * and a payment, like in the real app: a cancellation pays this money back.
 *
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {number} id
 */
async function markAsPaid(prisma, id) {
  const booking = await prisma.booking.update({
    where: { id },
    data: { status: 'CONFIRMED', pnr: createPnr() },
    include: { seats: true },
  });
  const amountPaisa = booking.seats.reduce(
    (sum, seat) => sum + seat.basePaisa + seat.serviceChargePaisa,
    0,
  );
  await prisma.payment.create({
    data: {
      bookingId: id,
      idempotencyKey: randomUUID(),
      provider: 'TEST',
      tranId: randomUUID(),
      valId: randomUUID(),
      amountPaisa,
      status: 'PAID',
      createdAt: booking.createdAt,
      finishedAt: booking.createdAt,
    },
  });

  return booking;
}

module.exports = {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  markAsPaid,
  prepareTrips,
};
