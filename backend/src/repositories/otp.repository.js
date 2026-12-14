/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').OtpPurpose} OtpPurpose
 */

/**
 * Saves a new code. An older code for the same purpose is replaced.
 *
 * @param {Db} db
 * @param {{ userId: number, purpose: OtpPurpose, codeHash: string, expiresAt: Date }} code
 */
function replaceCode(db, { userId, purpose, codeHash, expiresAt }) {
  return db.otpCode.upsert({
    where: { userId_purpose: { userId, purpose } },
    create: { userId, purpose, codeHash, expiresAt },
    update: { codeHash, expiresAt, attempts: 0 },
  });
}

/**
 * Uses up one try, and returns the hash to compare with.
 *
 * WHY count before comparing: many guesses can arrive together. Each one must
 * take a try from the database first, and the database gives out only maxTries.
 *
 * @param {Db} db
 * @param {{ userId: number, purpose: OtpPurpose, maxTries: number, now: Date }} search
 * @returns {Promise<string | null>} null when there is no code, it is too old, or no try is left
 */
async function takeTry(db, { userId, purpose, maxTries, now }) {
  const [code] = await db.otpCode.updateManyAndReturn({
    where: {
      userId,
      purpose,
      attempts: { lt: maxTries },
      expiresAt: { gt: now },
    },
    data: { attempts: { increment: 1 } },
    select: { codeHash: true },
  });

  return code?.codeHash ?? null;
}

/**
 * Deletes a used code, so it works only once.
 *
 * @param {Db} db
 * @param {{ userId: number, purpose: OtpPurpose, codeHash: string }} code
 * @returns {Promise<boolean>} false when it was already used or replaced
 */
async function deleteCode(db, { userId, purpose, codeHash }) {
  const { count } = await db.otpCode.deleteMany({
    where: { userId, purpose, codeHash },
  });

  return count === 1;
}

module.exports = { deleteCode, replaceCode, takeTry };
