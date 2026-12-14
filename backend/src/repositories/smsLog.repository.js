const NEWEST_ONLY = 20;

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {{ userId: number, phone: string, text: string, createdAt: Date }} data
 */
function insertSms(db, data) {
  return db.smsLog.create({ data });
}

/**
 * @param {import('@prisma/client').PrismaClient} db
 * @param {number} userId only the messages of this user
 */
function findNewestSms(db, userId) {
  return db.smsLog.findMany({
    where: { userId },
    select: { id: true, phone: true, text: true, createdAt: true },
    orderBy: { id: 'desc' },
    take: NEWEST_ONLY,
  });
}

module.exports = { findNewestSms, insertSms };
