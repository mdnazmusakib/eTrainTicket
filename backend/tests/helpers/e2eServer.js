const express = require('express');

const { createApp } = require('../../src/app');
const { loadEnv } = require('../../src/config/loadEnv');
const { createMemoryWindowStore } = require('../../src/lib/memoryWindowStore');
const migrateTestDatabase = require('./migrateTestDatabase');
const { JWT_SECRET } = require('./testApp');
const { createTestClient } = require('./testDatabase');

const PORT = 3100;

/**
 * The server for the browser tests: the real app with the test database and a
 * fake mailbox. The tests read the email code from this mailbox.
 *
 * WHY not in src/: nobody may ever start the mailbox on the internet. It shows
 * the codes of all users. For the same reason, only this PC can reach it.
 */
async function startE2eServer() {
  loadEnv();
  migrateTestDatabase();

  const prisma = createTestClient();
  await prisma.user.deleteMany();

  const mails = [];
  const app = express();
  app.get('/test/last-mail', (req, res) => {
    res.json(mails.findLast(({ to }) => to === req.query.to) ?? null);
  });
  app.use(
    createApp({
      prisma,
      jwtSecret: JWT_SECRET,
      mailer: { send: async (mail) => mails.push(mail) },
      windowStore: createMemoryWindowStore(),
    }),
  );

  app.listen(PORT, '127.0.0.1', (error) => {
    if (error) {
      throw error;
    }
    console.log(`E2E server is running at http://127.0.0.1:${PORT}`);
  });
}

startE2eServer();
