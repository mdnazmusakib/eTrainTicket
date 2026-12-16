/**
 * @typedef {import('@prisma/client').PrismaClient} Prisma
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * @param {Tx} tx
 * @param {{ paymentId: number, reason: import('@prisma/client').RefundReason, amountPaisa: number, deductionPaisa?: number, createdAt: Date, status?: 'PAID', paidAt?: Date, paidById?: number }} data
 */
function insertRefund(tx, data) {
  return tx.refund.create({ data });
}

/**
 * Finds refunds that must be paid out, the oldest first. Not the ones in cash: a
 * person must hand them over (R22.8).
 *
 * @param {Prisma} db
 * @param {{ createdUntil: Date, limit: number }} search
 */
function findDueRefunds(db, { createdUntil, limit }) {
  return db.refund.findMany({
    where: {
      status: 'PENDING',
      createdAt: { lte: createdUntil },
      payment: { provider: { not: 'CASH' } },
    },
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

/**
 * Marks the waiting refund of a counter ticket as paid in cash. Checking and
 * changing are one step, so two staff members can never both pay it.
 *
 * @param {Prisma} db
 * @param {number} bookingId
 * @param {{ paidById: number, paidAt: Date }} data
 * @returns {Promise<boolean>} false when there is nothing to pay any more
 */
async function payCash(db, bookingId, { paidById, paidAt }) {
  const { count } = await db.refund.updateMany({
    where: {
      status: 'PENDING',
      payment: { bookingId, provider: 'CASH' },
    },
    data: { status: 'PAID', paidAt, paidById },
  });

  return count === 1;
}

/**
 * The cash that this staff member has paid back in a period, the newest first.
 *
 * @param {Prisma} db
 * @param {number} paidById
 * @param {{ from: Date, until: Date }} period "until" does not belong to it
 */
function findPaidBy(db, paidById, { from, until }) {
  return db.refund.findMany({
    where: { paidById, paidAt: { gte: from, lt: until } },
    orderBy: { id: 'desc' },
    select: {
      id: true,
      amountPaisa: true,
      paidAt: true,
      payment: { select: { booking: { select: { pnr: true } } } },
    },
  });
}

module.exports = {
  findDueRefunds,
  findPaidBy,
  insertRefund,
  markRefundPaid,
  payCash,
};
