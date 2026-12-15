const {
  createPaymentGateways,
} = require('./adapters/payment/createPaymentGateways');
const { createApp } = require('./app');
const { readServerSettings } = require('./config/env');
const { loadEnv } = require('./config/loadEnv');
const { createServices } = require('./container');
const { createJobs, startJobs } = require('./jobs');
const { createMailer } = require('./lib/mailer');
const { createPrismaClient } = require('./lib/prisma');
const { connectRedis } = require('./lib/redis');
const { createRedisCacheStore } = require('./lib/redisCacheStore');
const { createRedisLockStore } = require('./lib/redisLockStore');
const { createRedisWindowStore } = require('./lib/redisWindowStore');
const { startHoldTimers } = require('./realtime/holdTimers');
const { startSeatUpdates } = require('./realtime/seatUpdates');

loadEnv();
const { port, databaseUrl, jwtSecret, payment, redisUrl, smtp } =
  readServerSettings(process.env);

const prisma = createPrismaClient(databaseUrl);
const now = () => new Date();
const redis = connectRedis(redisUrl);
const services = createServices({
  prisma,
  jwtSecret,
  mailer: createMailer(smtp),
  windowStore: createRedisWindowStore(redis, 'etrain:rate-limit:'),
  cacheStore: createRedisCacheStore(redis, 'etrain:cache:'),
  lockStore: createRedisLockStore(redis, 'etrain:lock:'),
  paymentGateways: createPaymentGateways({
    settings: payment,
    now,
    isProduction: process.env.NODE_ENV === 'production',
  }),
  websiteUrl: payment.websiteUrl,
  now,
});

const server = createApp(services).listen(port, (error) => {
  // WHY this check: Express 5 also calls this function when listening FAILS
  // (for example, the port is already in use). Without it we would log a false success.
  if (error) {
    throw error;
  }

  console.log(`Server is running at http://localhost:${port}`);

  // WHY here and not in container.js: tests build many apps, and none of them may
  // start jobs.
  startJobs(createJobs({ ...services, prisma, now }));
});
startSeatUpdates({ ...services, httpServer: server });
startHoldTimers({ ...services, now });
