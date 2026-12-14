const { loadEnv } = require('../src/config/loadEnv');
const { createPrismaClient } = require('../src/lib/prisma');
const { generateTrips } = require('../src/services/tripGeneration.service');

/**
 * Adds the missing trips to the database in DATABASE_URL. Run it by hand for
 * now; a daily job will call the same service in phase P4 (BR-37).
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
