/**
 * @typedef {import('@prisma/client').PrismaClient} Prisma
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * @param {Tx} tx the transaction of the booking: both are saved, or nothing
 * @param {{ bookingId: number, type: import('@prisma/client').EmailType, toEmail: string, sendAfter: Date }} data
 */
function insertEmail(tx, data) {
  return tx.emailOutbox.create({ data, select: { id: true } });
}

/**
 * Takes the next email that must go out, for one try.
 *
 * WHY "FOR UPDATE SKIP LOCKED": two servers may run the job at the same moment.
 * The second one does not wait for this row, and takes the next one.
 *
 * WHY the next time is saved before the try: when the server stops in the middle,
 * the email is tried again later.
 *
 * @param {Prisma} db
 * @param {Date} now
 * @param {(attempts: number) => Date} getNextTry from the number of this try
 */
function takeDueEmail(db, now, getNextTry) {
  return db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw`
      SELECT id, attempts FROM "EmailOutbox"
      WHERE status = 'PENDING' AND "sendAfter" <= ${now}
      ORDER BY "sendAfter", id
      LIMIT 1
      FOR UPDATE SKIP LOCKED`;
    if (!row) {
      return null;
    }
    const attempts = row.attempts + 1;

    return tx.emailOutbox.update({
      where: { id: row.id },
      data: { attempts, sendAfter: getNextTry(attempts) },
    });
  });
}

/**
 * @param {Prisma} db
 * @param {number} id
 * @param {{ status?: import('@prisma/client').EmailStatus, sentAt?: Date, lastError?: string | null }} data
 */
function updateEmail(db, id, data) {
  return db.emailOutbox.update({ where: { id }, data, select: { id: true } });
}

module.exports = { insertEmail, takeDueEmail, updateEmail };
