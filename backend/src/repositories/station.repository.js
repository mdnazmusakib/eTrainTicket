/**
 * Adds new stations and updates existing ones, found by their code.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} db the client, or an open transaction
 * @param {{ code: string, nameEn: string, nameBn: string }[]} stations
 * @returns {Promise<Map<string, number>>} the database id of every station code
 */
async function upsertStations(db, stations) {
  const idByCode = new Map();

  for (const station of stations) {
    const { id } = await db.station.upsert({
      where: { code: station.code },
      create: station,
      update: station,
      select: { id: true },
    });
    idByCode.set(station.code, id);
  }

  return idByCode;
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @returns {Promise<{ code: string, nameEn: string, nameBn: string }[]>} sorted by English name
 */
function findStations(db) {
  return db.station.findMany({
    orderBy: { nameEn: 'asc' },
    omit: { id: true },
  });
}

module.exports = { findStations, upsertStations };
