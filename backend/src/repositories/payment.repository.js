/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {import('@prisma/client').Payment} Payment
 */

/**
 * @param {Db} db
 * @param {{ userId: number, bookingId: number, upgradeId: number | null, idempotencyKey: string }} search
 * @returns {Promise<Payment | null>} null also for the booking of another user
 */
function findByKey(db, { userId, bookingId, upgradeId, idempotencyKey }) {
  return db.payment.findFirst({
    where: { bookingId, upgradeId, idempotencyKey, booking: { userId } },
  });
}

/**
 * Finds the payment that a new request must not start again: it has the same
 * key, or the user can still pay it.
 *
 * @param {Tx} tx
 * @param {{ bookingId: number, upgradeId: number | null }} target
 * @param {string} idempotencyKey
 * @returns {Promise<Payment | null>}
 */
function findReusable(tx, target, idempotencyKey) {
  return tx.payment.findFirst({
    where: { ...target, OR: [{ idempotencyKey }, { status: 'PENDING' }] },
  });
}

/**
 * @param {Db} db
 * @param {{ userId: number, bookingId: number, upgradeId: number | null, provider: import('@prisma/client').PaymentProvider }} search
 * @returns {Promise<Payment | null>} a payment without a result at another company
 */
function findOpenElsewhere(db, { userId, bookingId, upgradeId, provider }) {
  return db.payment.findFirst({
    where: {
      bookingId,
      upgradeId,
      booking: { userId },
      status: 'PENDING',
      provider: { not: provider },
    },
  });
}

/**
 * @param {Db} db
 * @param {{ userId: number, bookingId: number, upgradeId: number | null, provider: import('@prisma/client').PaymentProvider }} search
 * @returns {Promise<boolean>} can the user go back to an open page of this company?
 */
async function hasOpenPage(db, { userId, bookingId, upgradeId, provider }) {
  const count = await db.payment.count({
    where: {
      bookingId,
      upgradeId,
      booking: { userId },
      status: 'PENDING',
      provider,
      gatewayUrl: { not: null },
    },
  });
  return count > 0;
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
 * Payments that we must ask the payment company about: all without a result, and
 * the young ones that ended without money.
 *
 * @param {Db} db
 * @param {{ createdUntil: Date, endedAfter: Date }} times
 * @returns {Promise<(Payment & { booking: { expiresAt: Date }, upgrade: { expiresAt: Date } | null })[]>} the oldest first
 */
function findToCheck(db, { createdUntil, endedAfter }) {
  return db.payment.findMany({
    where: {
      createdAt: { lte: createdUntil },
      OR: [
        { status: 'PENDING' },
        {
          status: { in: ['FAILED', 'CANCELLED'] },
          createdAt: { gt: endedAfter },
        },
      ],
    },
    include: {
      booking: { select: { expiresAt: true } },
      upgrade: { select: { expiresAt: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * What a payment company wants to know about a booking.
 *
 * @param {Db} db
 * @param {number} bookingId
 */
function findOrder(db, bookingId) {
  return db.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      user: { select: { name: true, email: true, phone: true } },
      trip: { select: { train: { select: { number: true, nameEn: true } } } },
      _count: { select: { seats: true } },
    },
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
 * @param {Pick<Payment, 'bookingId' | 'upgradeId' | 'idempotencyKey' | 'provider' | 'tranId' | 'amountPaisa' | 'createdAt'>} data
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
 * The payment that has paid for a ticket, not the one for a change to a seat. There is
 * never more than one.
 *
 * @param {Db} db
 * @param {number} bookingId
 */
function findPaid(db, bookingId) {
  return db.payment.findFirstOrThrow({
    where: { bookingId, upgradeId: null, status: 'PAID' },
  });
}

module.exports = {
  findByKey,
  findById,
  findByTranId,
  findOpenElsewhere,
  findOrder,
  findPaid,
  findReusable,
  findToCheck,
  hasOpenPage,
  insertPayment,
  sumPrice,
  updatePayment,
};
