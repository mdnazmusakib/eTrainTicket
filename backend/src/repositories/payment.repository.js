/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {import('@prisma/client').Payment} Payment
 */

/**
 * @param {Db} db
 * @param {{ userId: number, bookingId: number, idempotencyKey: string }} search
 * @returns {Promise<Payment | null>} null also for the booking of another user
 */
function findByKey(db, { userId, bookingId, idempotencyKey }) {
  return db.payment.findFirst({
    where: { bookingId, idempotencyKey, booking: { userId } },
  });
}

/**
 * Finds the payment that a new request must not start again: it has the same
 * key, or the user can still pay it.
 *
 * @param {Tx} tx
 * @param {number} bookingId
 * @param {string} idempotencyKey
 * @returns {Promise<Payment | null>}
 */
function findReusable(tx, bookingId, idempotencyKey) {
  return tx.payment.findFirst({
    where: { bookingId, OR: [{ idempotencyKey }, { status: 'PENDING' }] },
  });
}

/** @param {Db} db @param {number} id */
function findById(db, id) {
  return db.payment.findUniqueOrThrow({ where: { id } });
}

/** @param {Db} db @param {string} tranId */
function findByTranId(db, tranId) {
  return db.payment.findUnique({ where: { tranId } });
}

/**
 * @param {Db} db
 * @param {Date} createdUntil
 * @returns {Promise<Payment[]>} payments without a result, the oldest first
 */
function findOpen(db, createdUntil) {
  return db.payment.findMany({
    where: { status: 'PENDING', createdAt: { lte: createdUntil } },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * The price of the tickets as they were held, never a newer one (R9.5).
 *
 * @param {Db} db
 * @param {number} bookingId
 * @returns {Promise<number>}
 */
async function sumPrice(db, bookingId) {
  const { _sum: sum } = await db.bookingSeat.aggregate({
    where: { bookingId },
    _sum: { basePaisa: true, serviceChargePaisa: true },
  });

  return sum.basePaisa + sum.serviceChargePaisa;
}

/**
 * @param {Tx} tx
 * @param {Pick<Payment, 'bookingId' | 'idempotencyKey' | 'tranId' | 'amountPaisa' | 'createdAt'>} data
 */
function insertPayment(tx, data) {
  return tx.payment.create({ data });
}

/**
 * @param {Db} db
 * @param {number} id
 * @param {Partial<Payment>} data
 */
function updatePayment(db, id, data) {
  return db.payment.update({ where: { id }, data });
}

/**
 * @param {Tx} tx
 * @param {{ paymentId: number, reason: import('@prisma/client').RefundReason, amountPaisa: number, createdAt: Date }} data
 */
function insertRefund(tx, data) {
  return tx.refund.create({ data });
}

module.exports = {
  findByKey,
  findById,
  findByTranId,
  findOpen,
  findReusable,
  insertPayment,
  insertRefund,
  sumPrice,
  updatePayment,
};
