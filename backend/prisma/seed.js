const { readAdminSettings } = require('../src/config/env');
const { loadEnv } = require('../src/config/loadEnv');
const { createPrismaClient } = require('../src/lib/prisma');
const { seedAdmin } = require('../src/services/seedAdmin.service');
const {
  seedReferenceData,
} = require('../src/services/seedReferenceData.service');

const stations = require('../../data/stations.json');
const trains = require('../../data/trains_updated.json');

/** Fills the database in DATABASE_URL with the stations, trains, stops and the admin. */
async function main() {
  loadEnv();
  // Before any work, so a missing setting stops the seed at once.
  const admin = readAdminSettings(process.env);
  const prisma = createPrismaClient(process.env.DATABASE_URL);

  try {
    const counts = await seedReferenceData(prisma, { stations, trains });
    console.log(
      `Seed finished: ${counts.stations} stations, ${counts.trains} trains, ${counts.stops} stops.`,
    );

    const isNew = await seedAdmin(prisma, admin);
    console.log(
      isNew ? 'Admin created.' : 'Admin exists already: not changed.',
    );
  } finally {
    // WHY finally: an open connection would keep this program running after an error.
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error.message);
  // WHY not process.exit(): this lets Node finish printing, and still tells
  // CI that the command failed.
  process.exitCode = 1;
});
