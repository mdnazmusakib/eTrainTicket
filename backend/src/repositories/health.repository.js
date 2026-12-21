/**
 * Asks the database the smallest possible question. It reads no table, so it also
 * works while a migration runs.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @returns {Promise<void>} fails when the database does not answer
 */
async function pingDatabase(db) {
  await db.$queryRaw`SELECT 1`;
}

module.exports = { pingDatabase };
