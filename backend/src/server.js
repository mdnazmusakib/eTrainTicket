const { createApp } = require('./app');
const { readServerSettings } = require('./config/env');
const { loadEnv } = require('./config/loadEnv');
const { createPrismaClient } = require('./lib/prisma');

loadEnv();
const { port, databaseUrl, jwtSecret } = readServerSettings(process.env);

const app = createApp({ prisma: createPrismaClient(databaseUrl), jwtSecret });

app.listen(port, (error) => {
  // WHY this check: Express 5 also calls this function when listening FAILS
  // (for example, the port is already in use). Without it we would log a false success.
  if (error) {
    throw error;
  }

  console.log(`Server is running at http://localhost:${port}`);
});
