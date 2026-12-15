/**
 * @typedef {object} RecentSearch
 * @property {string} from station code
 * @property {string} to
 * @property {Date} date
 * @property {string} classCode
 */

/**
 * @param {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} userId only the searches of this user
 * @param {number} limit
 * @returns {Promise<RecentSearch[]>} newest first
 */
async function findNewestSearches(db, userId, limit) {
  const rows = await db.recentSearch.findMany({
    where: { userId },
    orderBy: [{ searchedAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });

  return rows.map(({ fromCode, toCode, date, classCode }) => ({
    from: fromCode,
    to: toCode,
    date,
    classCode,
  }));
}

/**
 * Saves a search. The same route is saved only once, with the newest date and class.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} userId
 * @param {RecentSearch} search
 * @param {Date} searchedAt
 */
function saveSearch(db, userId, { from, to, date, classCode }, searchedAt) {
  const route = { userId, fromCode: from, toCode: to };
  const details = { date, classCode, searchedAt };

  return db.recentSearch.upsert({
    where: { userId_fromCode_toCode: route },
    create: { ...route, ...details },
    update: details,
  });
}

/**
 * Keeps only the newest searches of a user.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} db
 * @param {number} userId
 * @param {number} limit
 */
async function deleteOldSearches(db, userId, limit) {
  const oldRows = await db.recentSearch.findMany({
    where: { userId },
    orderBy: [{ searchedAt: 'desc' }, { id: 'desc' }],
    skip: limit,
    select: { id: true },
  });

  await db.recentSearch.deleteMany({
    where: { id: { in: oldRows.map(({ id }) => id) } },
  });
}

module.exports = { deleteOldSearches, findNewestSearches, saveSearch };
