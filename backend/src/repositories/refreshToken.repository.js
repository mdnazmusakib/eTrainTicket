/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 */

/**
 * @param {Db} db
 * @param {{ userId: number, tokenHash: string, expiresAt: Date }} data
 */
function insertToken(db, data) {
  return db.refreshToken.create({ data });
}

/**
 * @param {Db} db
 * @param {string} tokenHash
 */
function findToken(db, tokenHash) {
  return db.refreshToken.findUnique({ where: { tokenHash } });
}

/**
 * Ends one login.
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
 * Ends all logins of a user, on every device.
 *
 * @param {Db} db
 * @param {number} userId
 * @param {Date} now
 */
function revokeAllTokens(db, userId, now) {
  return db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
}

/**
 * Forgets all logins of a user. WHY not revokeAllTokens: a revoked token that
 * is used again starts the alarm for stolen tokens. After a password change,
 * the other devices still have their old tokens, and that is normal.
 *
 * @param {Db} db
 * @param {number} userId
 */
function deleteAllTokens(db, userId) {
  return db.refreshToken.deleteMany({ where: { userId } });
}

module.exports = {
  deleteAllTokens,
  findToken,
  insertToken,
  revokeAllTokens,
  revokeToken,
};
