/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 */

/**
 * @param {Db} db
 * @param {{ userId: number, tokenHash: string, tokenVersion: number, expiresAt: Date }} data
 */
function insertToken(db, data) {
  return db.refreshToken.create({ data });
}

/**
 * @param {Db} db
 * @param {string} tokenHash
 */
function findToken(db, tokenHash) {
  return db.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { tokenVersion: true } } },
  });
}

/**
 * Marks a token as replaced by a new one.
 *
 * WHY the condition "revokedAt: null" is inside the update: when several
 * requests use one token together, the database lets only one of them change
 * the row.
 *
 * @param {Db} db
 * @param {string} tokenHash
 * @param {Date} now
 * @returns {Promise<boolean>} false when the token was already used or does not exist
 */
async function revokeToken(db, tokenHash, now) {
  const { count } = await db.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: now },
  });

  return count === 1;
}

/**
 * @param {Db} db
 * @param {string} tokenHash
 * @param {Date} since
 * @returns {Promise<boolean>} true when the token was replaced at this time or later
 */
async function wasReplacedSince(db, tokenHash, since) {
  const count = await db.refreshToken.count({
    where: { tokenHash, revokedAt: { gte: since } },
  });

  return count === 1;
}

/**
 * Ends one login. WHY the row is deleted: a replaced token works a few more
 * seconds, but a token must not work after the logout.
 *
 * @param {Db} db
 * @param {string} tokenHash
 */
function deleteToken(db, tokenHash) {
  return db.refreshToken.deleteMany({ where: { tokenHash } });
}

/**
 * Cleans up after raiseTokenVersion, which has already made these tokens invalid.
 *
 * @param {Db} db
 * @param {number} userId
 */
function deleteAllTokens(db, userId) {
  return db.refreshToken.deleteMany({ where: { userId } });
}

module.exports = {
  deleteAllTokens,
  deleteToken,
  findToken,
  insertToken,
  revokeToken,
  wasReplacedSince,
};
