const { createTestGateway } = require('../../src/adapters/payment/testGateway');
const { createApp } = require('../../src/app');
const { createServices } = require('../../src/container');
const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');

const { NO_CACHE } = require('./cacheStores');
const { createMemoryLockStore } = require('./lockStores');

const JWT_SECRET = 'test-only-secret-that-protects-nothing-real';

/**
 * Builds the real app with a fake mailer and empty rate limits.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {() => Date} needs.now
 * @param {import('../../src/lib/cache').CacheStore} [needs.cacheStore]
 * @param {import('../../src/lib/seatLock').LockStore} [needs.lockStore]
 * @param {import('../../src/lib/rateLimiter').WindowStore} [needs.windowStore] in place of Redis
 * @param {ReturnType<import('../../src/adapters/payment/createPaymentGateways').createPaymentGateways>} [needs.paymentGateways]
 * @param {ReturnType<import('../../src/adapters/refund/simulatedRefund').createSimulatedRefund>} [needs.refundGateway]
 * @returns {{ app: import('express').Express, services: ReturnType<typeof createServices>, mails: { to: string, subject: string, text: string }[], mailer: import('../../src/lib/mailer').Mailer }}
 */
function createTestApp({
  prisma,
  now,
  cacheStore = NO_CACHE,
  lockStore = createMemoryLockStore(),
  windowStore = createMemoryWindowStore(),
  refundGateway,
  paymentGateways = { TEST: createTestGateway({ now, isProduction: false }) },
}) {
  const mails = [];
  const mailer = {
    async send(mail) {
      mails.push(mail);
    },
  };
  const services = createServices({
    prisma,
    jwtSecret: JWT_SECRET,
    mailer,
    windowStore,
    cacheStore,
    lockStore,
    paymentGateways,
    refundGateway,
    websiteUrl: 'http://localhost:5173',
    now,
  });

  return { app: createApp(services), services, mails, mailer };
}

module.exports = { JWT_SECRET, createTestApp };
