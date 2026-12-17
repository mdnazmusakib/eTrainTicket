const { loadEnv } = require('../src/config/loadEnv');
const { createPrismaClient } = require('../src/lib/prisma');
const { generateTrips } = require('../src/services/tripGeneration.service');

/**
 * Adds the missing trips to the database in DATABASE_URL. The server does the
 * same when it starts and every night (src/jobs), so this command is only for a
 * new database.
 */
async function main() {
  loadEnv();
  const prisma = createPrismaClient(process.env.DATABASE_URL);

  try {
    const added = await generateTrips(prisma, new Date());
    console.log(
      `Trips ready: ${added.trips} trips and ${added.coaches} coaches added.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Trip generation failed:', error.message);
  process.exitCode = 1;
});
