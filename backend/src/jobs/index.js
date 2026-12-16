const cron = require('node-cron');

const { generateTrips } = require('../services/tripGeneration.service');
const { logger } = require('../lib/logger');

/**
 * @typedef {object} Job
 * @property {string} name
 * @property {string} schedule minute, hour, day, month, weekday. A star means "every"
 * @property {() => Promise<void>} run
 */

/**
 * The work that nobody has to start (BR-37). Every job is safe to run twice, and
 * also on two servers at the same time.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../services/bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../services/payment.service').createPaymentService>} needs.paymentService
 * @param {ReturnType<import('../services/refund.service').createRefundService>} needs.refundService
 * @param {ReturnType<import('../services/seatNotice.service').createSeatNoticeService>} needs.seatNoticeService
 * @param {ReturnType<import('../services/seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {ReturnType<import('../services/tripCancellation.service').createTripCancellationService>} needs.tripCancellationService
 * @param {ReturnType<import('../services/emailOutbox.service').createEmailOutboxService>} needs.emailOutboxService
 * @param {() => Date} needs.now
 * @returns {Job[]}
 */
function createJobs({
  prisma,
  bookingLifecycle,
  paymentService,
  refundService,
  seatNoticeService,
  seatUpgradeService,
  tripCancellationService,
  emailOutboxService,
  now,
}) {
  return [
    {
      name: 'end holds that are over',
      schedule: '* * * * *',
      async run() {
        const count = await bookingLifecycle.expireOverdue();
        if (count > 0) {
          logger.info(`Holds ended: ${count}`);
        }
      },
    },
    {
      name: 'end seat changes that nobody has paid',
      schedule: '* * * * *',
      run: () => seatUpgradeService.expireOverdue(),
    },
    {
      // R10.5: a message of the payment service can get lost.
      name: 'ask for open payments',
      schedule: '* * * * *',
      run: () => paymentService.checkOpenPayments(),
    },
    {
      // Before the refunds and emails: it makes new ones.
      name: 'cancel bookings of cancelled trips',
      schedule: '* * * * *',
      run: () => tripCancellationService.cancelBookings(),
    },
    {
      name: 'pay refunds back',
      schedule: '* * * * *',
      run: () => refundService.payDue(),
    },
    {
      // R8.6. Before the emails: it makes new ones.
      name: 'tell standing passengers about free seats',
      schedule: '* * * * *',
      run: () => seatNoticeService.tellStanding(),
    },
    {
      name: 'send emails',
      schedule: '* * * * *',
      run: () => emailOutboxService.sendDue(),
    },
    {
      name: 'create the trips of new days',
      // 03:00 at night, when few people use the app. The time is not important:
      // one more day is always ready (BR-13).
      schedule: '0 3 * * *',
      async run() {
        const { trips } = await generateTrips(prisma, now());
        if (trips > 0) {
          logger.info(`New trips: ${trips}`);
        }
      },
    },
  ];
}

/**
 * Starts every job now, and then again and again.
 *
 * WHY also now: the server may have been off at 03:00.
 *
 * @param {Job[]} jobs
 * @param {typeof cron.schedule} [schedule]
 * @returns {() => Promise<void>} starts no new run, and waits for the running ones
 */
function startJobs(jobs, schedule = cron.schedule) {
  const tasks = [];
  const running = new Set();

  for (const { name, schedule: times, run } of jobs) {
    // A problem in a job must never stop the server. The next run tries again.
    const runSafely = () => {
      const work = run()
        .catch((error) => logger.error(`Job "${name}" failed:`, error))
        .finally(() => running.delete(work));
      running.add(work);
      return work;
    };

    tasks.push(
      schedule(times, runSafely, {
        name,
        timezone: 'Asia/Dhaka',
        // A slow run is not joined by a second one.
        noOverlap: true,
      }),
    );
    runSafely();
  }

  return async () => {
    await Promise.all(tasks.map((task) => task.stop()));
    await Promise.all(running);
  };
}

module.exports = { createJobs, startJobs };
