const { randomUUID } = require('node:crypto');

const { describeCounterTicket } = require('../domain/counterTicket');
const { toPersonKey } = require('../domain/nid');
const { addDays, toMoment, toServiceDate } = require('../domain/serviceDate');
const { NotFoundError } = require('../lib/errors');
const { createPnr } = require('../lib/pnr');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');
const { TRANSACTION_OPTIONS } = require('./seatSale.service');

const sumOf = (list, name) => list.reduce((sum, item) => sum + item[name], 0);

/**
 * Creates the service that sells tickets at the counter, for cash (R1.8, R1.9).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./seatSale.service').createSeatSale>} needs.seatSale
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createCounterService({
  prisma,
  seatSale,
  bookingLifecycle,
  events,
  now,
}) {
  /**
   * The ticket, its seats and the cash: all together, or nothing. WHY no hold
   * before: the customer stands here and pays at once.
   */
  async function saveSale(tx, plan, { staffId, customer }) {
    const soldAt = now();
    const purchaseDate = toServiceDate(soldAt);
    // The same guards as online. The limit of 4 is one number for both (BR-08).
    const seats = await seatSale.takeSeats(tx, plan, {
      nid: customer.nid,
      purchaseDate,
    });

    const bookingId = await seatSale.insertBooking(tx, plan, seats, {
      customerName: customer.name,
      customerPhone: customer.phone,
      customerNid: customer.nid,
      soldById: staffId,
      status: 'CONFIRMED',
      purchaseDate,
      createdAt: soldAt,
      // There is nothing to wait for.
      expiresAt: soldAt,
      pnr: createPnr(),
    });
    // No payment company knows this payment, so we make its numbers ourselves.
    const receipt = randomUUID();
    await paymentRepository.insertPayment(tx, {
      bookingId,
      provider: 'CASH',
      status: 'PAID',
      idempotencyKey: receipt,
      tranId: receipt,
      valId: receipt,
      amountPaisa: plan.fare.totalPaisa * seats.length,
      createdAt: soldAt,
      finishedAt: soldAt,
    });

    return bookingId;
  }

  /**
   * Sells up to 4 seats, or one standing ticket, to one customer, who has paid in
   * cash.
   *
   * A second click, or a second try after a lost answer, sells nothing twice: the
   * seats are taken then, and a person can have only one standing ticket.
   *
   * @param {number} staffId
   * @param {import('./seatSale.service').TicketChoice} choice
   * @param {{ name: string, phone: string, nid: string }} customer
   * @throws {NotFoundError | ValidationError | ConflictError}
   */
  async function sell(staffId, choice, customer) {
    const plan = await seatSale.planSale(choice, 'COUNTER');
    const { tripId } = plan;

    const id = await seatSale.withSeatLock(plan, async () => {
      // Holds that are over must not stop this customer: the ones on this train,
      // and the ones of an account with the same NID (BR-37).
      await bookingLifecycle.expireOverdue({
        tripId,
        user: { nid: { endsWith: toPersonKey(customer.nid) } },
      });
      return prisma.$transaction(
        (tx) => saveSale(tx, plan, { staffId, customer }),
        TRANSACTION_OPTIONS,
      );
    });

    events.emit('seats.changed', { tripId });
    return getSale(staffId, id);
  }

  /**
   * A ticket to print.
   *
   * @param {number} staffId
   * @param {number} id
   * @throws {NotFoundError} also when another staff member has sold it
   */
  async function getSale(staffId, id) {
    const booking = await bookingRepository.findSale(prisma, staffId, id);
    if (!booking) {
      throw new NotFoundError('You have not sold such a ticket.');
    }

    return describeCounterTicket(booking, now());
  }

  /**
   * What this staff member has sold and paid back today, and how much cash of it
   * must be in the drawer.
   *
   * @param {number} staffId
   */
  async function listToday(staffId) {
    const today = toServiceDate(now());
    const [bookings, refunds] = await Promise.all([
      bookingRepository.findSales(prisma, staffId, today),
      // The refund of a ticket from another day is also paid out of this drawer.
      refundRepository.findPaidBy(prisma, staffId, {
        from: toMoment(today, 0),
        until: toMoment(addDays(today, 1), 0),
      }),
    ]);
    const sales = bookings.map((booking) =>
      describeCounterTicket(booking, now()),
    );
    const soldPaisa = sumOf(sales, 'totalPaisa');
    const refundedPaisa = sumOf(refunds, 'amountPaisa');

    return {
      sales,
      refunds: refunds.map(({ id, amountPaisa, paidAt, payment }) => ({
        id,
        pnr: payment.booking.pnr,
        amountPaisa,
        paidAt,
      })),
      soldPaisa,
      refundedPaisa,
      cashPaisa: soldPaisa - refundedPaisa,
    };
  }

  return { getSale, listToday, sell };
}

module.exports = { createCounterService };
