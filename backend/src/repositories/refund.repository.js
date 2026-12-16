/**
 * @typedef {import('@prisma/client').PrismaClient} Prisma
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * @param {Tx} tx
 * @param {{ paymentId: number, reason: import('@prisma/client').RefundReason, amountPaisa: number, deductionPaisa?: number, createdAt: Date }} data
 */
function insertRefund(tx, data) {
  return tx.refund.create({ data });
}

/**
 * Finds refunds that must be paid out, the oldest first.
 *
 * @param {Prisma} db
 * @param {{ createdUntil: Date, limit: number }} search
 */
function findDueRefunds(db, { createdUntil, limit }) {
  return db.refund.findMany({
    where: { status: 'PENDING', createdAt: { lte: createdUntil } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      amountPaisa: true,
      payment: {
        select: {
          provider: true,
          valId: true,
          booking: { select: { id: true, user: { select: { email: true } } } },
        },
      },
    },
  });
}

/**
 * @param {Tx} tx
 * @param {number} id
 * @param {Date} paidAt
 * @returns {Promise<boolean>} false when another server was faster
 */
async function markRefundPaid(tx, id, paidAt) {
  const { count } = await tx.refund.updateMany({
    where: { id, status: 'PENDING' },
    data: { status: 'PAID', paidAt },
  });

  return count === 1;
}

module.exports = { findDueRefunds, insertRefund, markRefundPaid };
