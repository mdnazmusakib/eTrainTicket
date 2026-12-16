/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ userId: number, toEmail: string, subject: string, text: string, status: 'SENT' | 'FAILED', createdAt: Date }} data
 */
function insertEmail(db, data) {
  return db.emailLog.create({ data, select: { id: true } });
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ userId: number, newerThan: Date, afterId?: number, limit: number }} search only the emails of this user, the newest first
 */
function findEmails(db, { userId, newerThan, afterId, limit }) {
  return db.emailLog.findMany({
    // For Prisma, undefined means "no condition".
    where: {
      userId,
      status: 'SENT',
      createdAt: { gt: newerThan },
      id: { lt: afterId },
    },
    orderBy: { id: 'desc' },
    take: limit,
    select: {
      id: true,
      toEmail: true,
      subject: true,
      text: true,
      createdAt: true,
    },
  });
}

module.exports = { findEmails, insertEmail };
