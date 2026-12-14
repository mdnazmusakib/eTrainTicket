const { createApp } = require('./app');
const { readServerSettings } = require('./config/env');
const { loadEnv } = require('./config/loadEnv');
const { createMailer } = require('./lib/mailer');
const { createPrismaClient } = require('./lib/prisma');
const { connectRedis } = require('./lib/redis');
const { createRedisWindowStore } = require('./lib/redisWindowStore');

loadEnv();
const { port, databaseUrl, jwtSecret, redisUrl, smtp } = readServerSettings(
  process.env,
);

const app = createApp({
  prisma: createPrismaClient(databaseUrl),
  jwtSecret,
  mailer: createMailer(smtp),
  windowStore: createRedisWindowStore(
    connectRedis(redisUrl),
    'etrain:rate-limit:',
  ),
});

app.listen(port, (error) => {
  // WHY this check: Express 5 also calls this function when listening FAILS
  // (for example, the port is already in use). Without it we would log a false success.
  if (error) {
    throw error;
  }

  console.log(`Server is running at http://localhost:${port}`);
});
