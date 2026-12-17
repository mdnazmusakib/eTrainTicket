const { spawnSync } = require('node:child_process');
const path = require('node:path');

const { createPrismaClient } = require('../../src/lib/prisma');
const { toMigrationUrl } = require('./settings');

const BACKEND = path.join(__dirname, '..', '..');
const PRISMA = path.join(BACKEND, 'node_modules/prisma/build/index.js');

/** Applies the migrations that the online database does not have yet. */
function migrate(ownerUrl) {
  // "deploy" never deletes data, unlike "dev" and "reset".
  const { status } = spawnSync(
    process.execPath,
    [PRISMA, 'migrate', 'deploy'],
    {
      cwd: BACKEND,
      env: { ...process.env, DATABASE_URL: toMigrationUrl(ownerUrl) },
      stdio: 'inherit',
    },
  );
  if (status !== 0) {
    throw new Error('The migrations did not work. The reason is above.');
  }
}

/** Opens a database, works with it, and always closes it. */
async function use(databaseUrl, work) {
  const prisma = createPrismaClient(databaseUrl);
  try {
    return await work(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { migrate, use };
