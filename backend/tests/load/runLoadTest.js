const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');
const express = require('express');

const { createTestGateway } = require('../../src/adapters/payment/testGateway');
const { createApp } = require('../../src/app');
const { loadEnv } = require('../../src/config/loadEnv');
const { createServices } = require('../../src/container');
const { addDays, toServiceDate } = require('../../src/domain/serviceDate');
const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const { hashPassword } = require('../../src/lib/password');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const { findCoaches } = require('../helpers/bookings');
const { createExpiringCacheStore } = require('../helpers/cacheStores');
const { createMemoryLockStore } = require('../helpers/lockStores');
const migrateTestDatabase = require('../helpers/migrateTestDatabase');
const { JWT_SECRET } = require('../helpers/testApp');
const {
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { insertUser } = require('../helpers/testUsers');

const stations = require('../../../data/stations.json');
const trains = require('../../../data/trains_updated.json');

const PORT = 3300;
const SERVER_URL = `http://127.0.0.1:${PORT}`;
/** Only for this test. The real one is in the settings of the hosting company. */
const ORIGIN_SECRET = 'only-for-load-tests-it-protects-nothing';
const PASSWORD = 'only-for-load-tests';

/** 30 who take their own seats, 30 others who want the same seat, 1 for the start. */
const USERS = 61;
const OWN_SEATS = 120;
const RACE_SEATS = 4;

/** Busy routes. Their trains stop at many stations. */
const ROUTES = [
  { from: 'CGP', to: 'DAC' },
  { from: 'DAC', to: 'CGP' },
  { from: 'DAC', to: 'SYL' },
  { from: 'SYL', to: 'DAC' },
  { from: 'DAC', to: 'RAJ' },
];
/** Runs every day from Chattogram to Dhaka. */
const TRAIN = 703;

/** K6_PATH, or the folder of the zip file, or the program of an installation. */
function findK6() {
  const unzipped = 'D:\\tools\\k6\\k6.exe';
  return process.env.K6_PATH || (existsSync(unzipped) ? unzipped : 'k6');
}

/** Fills the test database with all trains, 2 days of trips, and test users. */
async function prepareData(prisma, now) {
  await clearReferenceData(prisma);
  await prisma.user.deleteMany();
  await seedReferenceData(prisma, { stations, trains });
  await generateTrips(prisma, now, 2);

  const passwordHash = await hashPassword(PASSWORD);
  const phones = Array.from(
    { length: USERS },
    (_, index) => `017000000${String(index).padStart(2, '0')}`,
  );
  await Promise.all(
    phones.map((phone, index) =>
      insertUser(prisma, {
        name: 'Load Test',
        email: `load${index}@example.com`,
        phone,
        nid: `50000000${String(index).padStart(2, '0')}`,
        passwordHash,
      }),
    ),
  );

  const date = addDays(toServiceDate(now), 1).toISOString().slice(0, 10);
  const { tripId, coaches } = await findCoaches(prisma, TRAIN, date, 'SHOVAN');
  const seats = coaches.flatMap(({ id, seatCount }) =>
    Array.from({ length: seatCount }, (_, index) => ({
      coachId: id,
      seatNumber: index + 1,
    })),
  );
  if (seats.length < OWN_SEATS + RACE_SEATS) {
    throw new Error(`Train ${TRAIN} has only ${seats.length} SHOVAN seats.`);
  }

  return {
    date,
    routes: ROUTES,
    phones,
    password: PASSWORD,
    journey: { tripId, from: 'CGP', to: 'DAC', class: 'SHOVAN' },
    raceSeats: seats.slice(0, RACE_SEATS),
    ownSeats: seats.slice(RACE_SEATS, RACE_SEATS + OWN_SEATS),
  };
}

/**
 * The real app, with the limits switched on. Redis is replaced by the memory of
 * this program, so the numbers show our code and the database, not the internet.
 */
function startServer(prisma, data) {
  const now = () => new Date();
  const services = createServices({
    prisma,
    jwtSecret: JWT_SECRET,
    mailer: { send: async () => {} },
    windowStore: createMemoryWindowStore(),
    cacheStore: createExpiringCacheStore(),
    lockStore: createMemoryLockStore(),
    paymentGateways: { TEST: createTestGateway({ now, isProduction: false }) },
    websiteUrl: 'http://localhost:5173',
    now,
  });
  const app = express();
  app.get('/test/data', (req, res) => res.json(data));
  app.use(createApp(services, { originSecret: ORIGIN_SECRET }));

  return new Promise((resolve, reject) => {
    // Only this PC can reach it.
    const server = app.listen(PORT, '127.0.0.1', (error) =>
      error ? reject(error) : resolve(server),
    );
  });
}

/** @returns {Promise<number>} 0 when k6 has kept all limits */
function runK6(only) {
  const script = path.join(__dirname, 'loadTest.k6.js');

  return new Promise((resolve, reject) => {
    spawn(findK6(), ['run', '--quiet', '--no-usage-report', script], {
      stdio: 'inherit',
      env: { ...process.env, SERVER_URL, ORIGIN_SECRET, ONLY: only },
    })
      .on('error', () =>
        reject(new Error('k6 was not found. Set K6_PATH to your k6.exe.')),
      )
      .on('exit', resolve);
  });
}

/**
 * Counts pairs of active tickets with the same seat on the same part of the way.
 *
 * WHY not from SeatReservation: the database refuses a second row there. This asks
 * the tickets themselves, so it also finds a ticket without its reservation.
 *
 * @returns {Promise<{ tickets: number, doubleSales: number }>}
 */
async function countSales(prisma) {
  const [counts] = await prisma.$queryRaw`
    WITH ticket AS (
      SELECT s.id, s."coachId", s."seatNumber", b."fromStopIndex", b."toStopIndex"
      FROM "BookingSeat" s JOIN "Booking" b ON b.id = s."bookingId"
      WHERE b.status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED')
        AND s."seatNumber" IS NOT NULL
    )
    SELECT
      (SELECT count(*)::int FROM ticket) AS tickets,
      (SELECT count(*)::int FROM ticket a JOIN ticket b
        ON a."coachId" = b."coachId" AND a."seatNumber" = b."seatNumber"
        AND a.id < b.id
        AND a."fromStopIndex" < b."toStopIndex"
        AND b."fromStopIndex" < a."toStopIndex") AS "doubleSales"`;

  return counts;
}

/** @param {string} [only] "search" or "seats". Without it, both run. */
async function main(only = '') {
  if (!['', 'search', 'seats'].includes(only)) {
    throw new Error('Write "search", "seats", or nothing.');
  }
  loadEnv();
  console.log('Preparing the test database. This takes about a minute.');
  await migrateTestDatabase();
  const prisma = createTestClient();

  try {
    const data = await prepareData(prisma, new Date());
    const server = await startServer(prisma, data);
    const k6Result = await runK6(only);
    server.closeAllConnections();
    server.close();

    const { tickets, doubleSales } = await countSales(prisma);
    const expected = only === 'search' ? 0 : OWN_SEATS + RACE_SEATS;
    console.log(
      `Tickets in the database: ${tickets} (expected ${expected}). Seats sold twice: ${doubleSales}.`,
    );

    const isGood = k6Result === 0 && tickets === expected && doubleSales === 0;
    console.log(isGood ? 'Load test PASSED.' : 'Load test FAILED.');
    process.exitCode = isGood ? 0 : 1;
  } finally {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
