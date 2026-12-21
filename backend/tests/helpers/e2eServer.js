const express = require('express');

const { createTestGateway } = require('../../src/adapters/payment/testGateway');
const { createApp } = require('../../src/app');
const {
  FEEDBACK_EMAIL_MINUTES,
  REFUND_PAYOUT_MINUTES,
} = require('../../src/config/business');
const { loadEnv } = require('../../src/config/loadEnv');
const { toMoment, toServiceDate } = require('../../src/domain/serviceDate');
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

const DAY_MINUTES = 24 * 60;
/** No real train has this number. */
const RUNNING_TRAIN = 899;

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
  /**
   * A browser test cannot wait until tomorrow. So there is a new train with the same
   * route that left half an hour ago, and these standing passengers change to it. The
   * trains of the other tests stay as they are.
   */
  app.post('/test/start-train', async (req, res) => {
    const bookings = await prisma.booking.findMany({
      where: {
        user: { email: { in: req.query.emails.split(',') } },
        status: 'CONFIRMED',
      },
      include: {
        trip: {
          include: {
            train: { include: { stops: true } },
            // WHY no XTRA coaches (planId): another test adds one to this train. The order
            // is fixed, so the first Shovan coach is always the same one.
            coaches: {
              where: { planId: null },
              orderBy: { position: 'asc' },
            },
          },
        },
      },
    });
    const { train, coaches } = bookings[0].trip;
    const left = new Date(Date.now() - 30 * 60_000);
    const serviceDate = toServiceDate(left);
    const startMin = Math.floor((left - toMoment(serviceDate, 0)) / 60_000);
    const firstMin = train.stops.find(
      ({ stopIndex }) => stopIndex === 0,
    ).departMin;
    /** The same time after the start, as minutes of a day and a day offset. */
    const shift = (minutes, dayOffset) => {
      if (minutes === null) {
        return [null, null];
      }
      const moved = minutes + dayOffset * DAY_MINUTES - firstMin + startMin;
      return [moved % DAY_MINUTES, Math.floor(moved / DAY_MINUTES)];
    };
    const { id: trainId } = await prisma.train.create({
      data: {
        number: RUNNING_TRAIN,
        nameEn: 'Running Express',
        nameBn: train.nameBn,
        isNightComputed: false,
        stops: {
          create: train.stops.map(({ stopIndex, stationId, km, ...times }) => {
            const [arriveMin, arriveDayOffset] = shift(
              times.arriveMin,
              times.arriveDayOffset,
            );
            const [departMin, departDayOffset] = shift(
              times.departMin,
              times.departDayOffset,
            );
            return {
              stopIndex,
              stationId,
              km,
              arriveMin,
              arriveDayOffset,
              departMin,
              departDayOffset,
            };
          }),
        },
      },
    });
    const trip = await prisma.trip.create({
      data: {
        trainId,
        serviceDate,
        departureAt: toMoment(serviceDate, startMin),
        coaches: {
          create: coaches.map(({ classCode, code, position, seatCount }) => ({
            classCode,
            code,
            position,
            seatCount,
          })),
        },
      },
      include: { coaches: true },
    });
    for (const { id, fromStopIndex, toStopIndex } of bookings) {
      const { id: coachId } = trip.coaches.find(
        ({ classCode }) => classCode === 'SHOVAN',
      );
      await prisma.booking.update({
        where: { id },
        data: {
          tripId: trip.id,
          seats: { updateMany: { where: {}, data: { coachId } } },
        },
      });
      for (let i = fromStopIndex; i < toStopIndex; i += 1) {
        await prisma.standingCount.upsert({
          where: { coachId_segmentIndex: { coachId, segmentIndex: i } },
          create: { coachId, segmentIndex: i, used: 1 },
          update: { used: { increment: 1 } },
        });
      }
    }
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
