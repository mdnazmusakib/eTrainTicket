const {
  createPaymentGateways,
} = require('./adapters/payment/createPaymentGateways');
const { createApp } = require('./app');
const { readServerSettings } = require('./config/env');
const { loadEnv } = require('./config/loadEnv');
const { createServices } = require('./container');
const { createJobs, startJobs } = require('./jobs');
const { logger } = require('./lib/logger');
const { createDemoMailer, createMailer } = require('./lib/mailer');
const { isOnPc } = require('./lib/databaseConnection');
const { createPrismaClient } = require('./lib/prisma');
const { connectRedis } = require('./lib/redis');
const { createRedisCacheStore } = require('./lib/redisCacheStore');
const { createRedisLockStore } = require('./lib/redisLockStore');
const { createRedisWindowStore } = require('./lib/redisWindowStore');
const { createStopServer } = require('./lib/stopServer');
const { startHoldTimers } = require('./realtime/holdTimers');
const { startSeatUpdates } = require('./realtime/seatUpdates');

// Node would print the whole error, also the personal data inside.
process.on('uncaughtException', (error) => {
  logger.error(
    'The server stops, because of an error nobody has caught:',
    error,
  );
  process.exit(1);
});

loadEnv();
const {
  isProduction,
  port,
  databaseUrl,
  jwtSecret,
  originSecret,
  commit,
  payment,
  redisUrl,
  smtp,
} = readServerSettings(process.env);

const prisma = createPrismaClient(databaseUrl);
const now = () => new Date();
const redis = connectRedis(redisUrl);
// WHY two names: the PC and the online server share one free Redis (Sakib,
// 2026-12-17). A saved search of one database would be wrong for the other one.
const redisName = isOnPc(databaseUrl) ? 'etrain' : 'etrain-online';
const services = createServices({
  prisma,
  jwtSecret,
  mailer: smtp ? createMailer(smtp) : createDemoMailer(),
  windowStore: createRedisWindowStore(redis, `${redisName}:rate-limit:`),
  cacheStore: createRedisCacheStore(redis, `${redisName}:cache:`),
  lockStore: createRedisLockStore(redis, `${redisName}:lock:`),
  paymentGateways: createPaymentGateways({
    settings: payment,
    now,
    isProduction,
  }),
  websiteUrl: payment.websiteUrl,
  now,
});

const server = createApp(services, { originSecret, commit }).listen(
  port,
  (error) => {
    // WHY this check: Express 5 also calls this function when listening FAILS
    // (for example, the port is already in use). Without it we would log a false success.
    if (error) {
      throw error;
    }

    logger.info(
      isProduction
        ? `Server is running on port ${port}`
        : `Server is running at http://localhost:${port}`,
    );
  },
);
const io = startSeatUpdates({
  ...services,
  httpServer: server,
  allowedOrigin: isProduction ? payment.websiteUrl : null,
});
startHoldTimers({ ...services, now });
// WHY here and not in container.js: tests build many apps, and none of them may
// start jobs.
const stopJobs = startJobs(createJobs({ ...services, prisma, now }));

const stopServer = createStopServer({ stopJobs, io, prisma, redis });
// SIGTERM comes from the hosting company, SIGINT from Ctrl+C. WHY once: a second
// Ctrl+C then ends the program at once.
process.once('SIGTERM', stopServer);
process.once('SIGINT', stopServer);
