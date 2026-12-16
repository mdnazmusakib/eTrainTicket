const express = require('express');

const { createTestGateway } = require('../../src/adapters/payment/testGateway');
const { createApp } = require('../../src/app');
const {
  FEEDBACK_EMAIL_MINUTES,
  REFUND_PAYOUT_MINUTES,
} = require('../../src/config/business');
const { loadEnv } = require('../../src/config/loadEnv');
const { createServices } = require('../../src/container');
const { startHoldTimers } = require('../../src/realtime/holdTimers');
const { startSeatUpdates } = require('../../src/realtime/seatUpdates');
const {
  seedReferenceData,
} = require('../../src/services/seedReferenceData.service');
const { seedAdmin } = require('../../src/services/seedAdmin.service');
const { NO_CACHE } = require('./cacheStores');
const { createMemoryLockStore } = require('./lockStores');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const migrateTestDatabase = require('./migrateTestDatabase');
const { JWT_SECRET } = require('./testApp');
const { clearReferenceData, createTestClient } = require('./testDatabase');
const { FIVE_TRAINS } = require('./testTrains');

const stations = require('../../../data/stations.json');

const PORT = 3100;

/** Fictional. This account exists only in the test database. */
const ADMIN = {
  name: 'Test Admin',
  email: 'admin@example.com',
  phone: '01900000000',
  nid: '1000000000',
  password: 'only-for-browser-tests',
};

/**
 * No limits here: all browser tests come from one IP address, so they would
 * block each other. rateLimit.test.js checks the limits.
 */
const NO_LIMITS = { hit: async () => 0, clear: async () => {} };

/**
 * The server for the browser tests: the real app with the test database and a
 * fake mailbox. The tests read the email code from this mailbox.
 *
 * WHY not in src/: nobody may ever start the mailbox on the internet. It shows
 * the codes of all users. For the same reason, only this PC can reach it.
 */
async function startE2eServer() {
  loadEnv();
  await migrateTestDatabase();

  const prisma = createTestClient();
  await clearReferenceData(prisma);
  await prisma.user.deleteMany();
  await seedAdmin(prisma, ADMIN);
  await seedReferenceData(prisma, { stations, trains: FIVE_TRAINS });
  await generateTrips(prisma, new Date());

  const mails = [];
  const app = express();
  app.get('/test/last-mail', async (req, res) => {
    // No jobs run here, so saved emails go out when a test asks for them.
    await services.emailOutboxService.sendDue();
    res.json(mails.findLast(({ to }) => to === req.query.to) ?? null);
  });
  /** A browser test cannot wait for the train, so the journey ends now. */
  app.post('/test/finish-journey', async (req, res) => {
    const arrivalAt = new Date(Date.now() - FEEDBACK_EMAIL_MINUTES * 60_000);
    const bookings = { user: { email: req.query.email }, status: 'CONFIRMED' };
    await prisma.booking.updateMany({ where: bookings, data: { arrivalAt } });
    await prisma.emailOutbox.updateMany({
      where: { type: 'FEEDBACK_REQUEST', booking: bookings },
      data: { sendAfter: new Date() },
    });
    res.sendStatus(204);
  });
  /** No test waits 10 minutes: the refunds of this user are paid back now. */
  app.post('/test/pay-refunds', async (req, res) => {
    const createdAt = new Date(Date.now() - REFUND_PAYOUT_MINUTES * 60_000);
    await prisma.refund.updateMany({
      where: { payment: { booking: { user: { email: req.query.email } } } },
      data: { createdAt },
    });
    await services.refundService.payDue();
    res.sendStatus(204);
  });
  const services = createServices({
    prisma,
    jwtSecret: JWT_SECRET,
    mailer: { send: async (mail) => mails.push(mail) },
    windowStore: NO_LIMITS,
    cacheStore: NO_CACHE,
    lockStore: createMemoryLockStore(),
    paymentGateways: {
      TEST: createTestGateway({ now: () => new Date(), isProduction: false }),
    },
    websiteUrl: 'http://localhost:5174',
  });
  app.use(createApp(services));

  const server = app.listen(PORT, '127.0.0.1', (error) => {
    if (error) {
      throw error;
    }
    console.log(`E2E server is running at http://127.0.0.1:${PORT}`);
  });
  startSeatUpdates({ ...services, httpServer: server });
  startHoldTimers({ ...services, now: () => new Date() });
}

startE2eServer();
