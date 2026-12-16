const { getPassenger } = require('../domain/bookingDetails');
const { describeCounterTicket } = require('../domain/counterTicket');
const { toPersonKey } = require('../domain/nid');
const { getCancellation } = require('../domain/refundPolicy');
const { ConflictError, NotFoundError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');

const REFUSED = {
  TRIP_CANCELLED:
    'The railway has cancelled this train. Please search the ticket again in a minute, and pay back 100%.',
  NO_REFUNDS: 'There is no refund for XTRA coaches and holiday trains.',
  TOO_LATE:
    'Tickets can be cancelled until 6 hours before the train leaves its first station.',
};

/**
 * Creates the service that pays counter tickets back, in cash (R22.8, BR-39).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createCounterRefundService({ prisma, bookingLifecycle, events, now }) {
  /**
   * @typedef {object} TicketProof
   * @property {string} pnr from the printed ticket
   * @property {string} nid the whole number, from the NID card of the customer
   */

  /**
   * @param {TicketProof} proof
   * @throws {NotFoundError} the same answer for a wrong PNR and a wrong NID, so
   *   nobody can find out which tickets exist
   * @throws {ConflictError} for a ticket from the website (R22.8)
   */
  async function read(db, { pnr, nid }) {
    const booking = await bookingRepository.findByPnr(db, pnr);
    if (
      !booking ||
      toPersonKey(getPassenger(booking).nid) !== toPersonKey(nid)
    ) {
      throw new NotFoundError('There is no ticket with this PNR and this NID.');
    }
    if (booking.channel !== 'COUNTER') {
      throw new ConflictError(
        'ONLINE_TICKET',
        'This ticket was bought online. Only the owner can cancel it, on the website.',
      );
    }

    return booking;
  }

  /**
   * The ticket, and how much money the customer gets back now.
   *
   * @param {TicketProof} proof
   */
  async function find(proof) {
    return describeCounterTicket(await read(prisma, proof), now());
  }

  /** @throws {ConflictError} when this ticket cannot be cancelled now */
  function getOpenQuote(booking) {
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictError(
        'NOT_A_TICKET',
        'This ticket is already cancelled.',
      );
    }
    const quote = getCancellation(booking, now());
    if (quote.phase !== 'OPEN') {
      throw new ConflictError(quote.phase, REFUSED[quote.phase]);
    }

    return quote;
  }

  /**
   * Cancels a ticket. The staff member pays the money at the same moment, so the
   * refund is already paid when it is saved.
   *
   * @param {number} staffId
   * @param {TicketProof & { refundPaisa: number }} input refundPaisa is what the page has shown
   * @throws {NotFoundError | ConflictError}
   */
  async function cancel(staffId, { refundPaisa, ...proof }) {
    const { id, trip } = await read(prisma, proof);

    await prisma.$transaction(async (tx) => {
      const locked = await bookingRepository.lockBooking(tx, id);
      // Read again after the lock: another counter may have been faster.
      const quote = getOpenQuote(await read(tx, proof));
      if (quote.refundPaisa !== refundPaisa) {
        throw new ConflictError(
          'REFUND_CHANGED',
          'The refund has changed, because the departure is closer now. Please look at the new amount.',
        );
      }

      const payment = await paymentRepository.findPaid(tx, id);
      await bookingLifecycle.transition(tx, locked, 'CANCELLED');
      await refundRepository.insertRefund(tx, {
        paymentId: payment.id,
        reason: 'CANCELLED_BY_USER',
        amountPaisa: quote.refundPaisa,
        deductionPaisa: quote.deductionPaisa,
        createdAt: now(),
        status: 'PAID',
        paidAt: now(),
        paidById: staffId,
      });
    });

    events.emit('seats.changed', { tripId: trip.id });
    return find(proof);
  }

  /**
   * Pays the refund that waits since the railway has cancelled the train (R22.11).
   *
   * @param {number} staffId
   * @param {TicketProof} proof
   * @throws {NotFoundError | ConflictError}
   */
  async function payWaiting(staffId, proof) {
    const { id } = await read(prisma, proof);
    const isPaidNow = await refundRepository.payCash(prisma, id, {
      paidById: staffId,
      paidAt: now(),
    });
    if (!isPaidNow) {
      throw new ConflictError(
        'NOTHING_TO_PAY',
        'No refund is waiting for this ticket.',
      );
    }

    return find(proof);
  }

  return { cancel, find, payWaiting };
}

module.exports = { createCounterRefundService };
