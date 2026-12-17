const { REFUND_PAYOUT_MINUTES } = require('../config/business');
const { describeBooking } = require('../domain/bookingDetails');
const { getCancellation } = require('../domain/refundPolicy');
const {
  ConflictError,
  NotFoundError,
  WrongCodeError,
} = require('../lib/errors');
const { cancelSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');
const { logger } = require('../lib/logger');

const MINUTE_MS = 60_000;

/** The rest waits for the next minute. */
const MAX_PAYOUTS_PER_RUN = 50;

const REFUSED = {
  TRIP_CANCELLED:
    'The railway has cancelled this train. You get all your money back by itself.',
  NO_REFUNDS:
    'Tickets for XTRA coaches and holiday trains cannot be cancelled.',
  TOO_LATE:
    'Tickets can be cancelled until 6 hours before the train leaves its first station.',
};

/**
 * Creates the service that cancels paid tickets and pays the money back (R22).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('./oneTimeCode.service').createOneTimeCodeService>} needs.oneTimeCodeService
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {ReturnType<import('../adapters/refund/simulatedRefund').createSimulatedRefund>} needs.refundGateway
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createRefundService({
  prisma,
  bookingLifecycle,
  oneTimeCodeService,
  smsSender,
  refundGateway,
  events,
  now,
}) {
  /**
   * @returns the booking, and what the user gets back now
   * @throws {NotFoundError} when the user has no such booking
   * @throws {ConflictError} when it is not a paid ticket, or cannot be cancelled now
   */
  async function findCancellable(db, userId, id) {
    const booking = await bookingRepository.findBooking(db, userId, id);
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictError(
        'NOT_A_TICKET',
        booking.pnr
          ? 'This ticket is already cancelled.'
          : 'Only paid tickets can be cancelled.',
      );
    }
    const quote = getCancellation(booking, now());
    if (quote.phase !== 'OPEN') {
      throw new ConflictError(quote.phase, REFUSED[quote.phase]);
    }

    return { booking, quote };
  }

  /**
   * Sends a code to the phone of the user (R22.12). Nothing is cancelled yet.
   *
   * @param {number} userId
   * @param {number} id
   */
  async function requestCode(userId, id) {
    const { booking, quote } = await findCancellable(prisma, userId, id);

    await oneTimeCodeService.send({
      userId,
      purpose: 'CANCEL_BOOKING',
      // The code is only for this ticket.
      newValue: String(id),
      deliver: (code) =>
        smsSender.send({
          userId,
          phone: booking.user.phone,
          text: cancelSms({ ...describeBooking(booking), ...quote, code }),
        }),
    });
  }

  /**
   * Cancels a ticket: the code is used, the seats are free, and the refund is
   * saved. All together in one transaction, or nothing.
   *
   * @param {number} userId
   * @param {number} id
   * @param {{ code: string, refundPaisa: number }} input refundPaisa is what the page has shown
   * @throws {WrongCodeError | NotFoundError | ConflictError}
   */
  async function cancel(userId, id, { code, refundPaisa }) {
    // A wrong ticket must not use up a try of the code.
    await findCancellable(prisma, userId, id);

    await oneTimeCodeService.use(
      { userId, purpose: 'CANCEL_BOOKING', code },
      async (tx, savedId) => {
        if (savedId !== String(id)) {
          throw new WrongCodeError();
        }
        const locked = await bookingRepository.lockBooking(tx, id);
        // Asked again after the lock: the time goes on while the user types.
        const { quote } = await findCancellable(tx, userId, id);
        if (quote.refundPaisa !== refundPaisa) {
          throw new ConflictError(
            'REFUND_CHANGED',
            'The refund has changed, because the departure is closer now. Please look at the new amount. Your code still works.',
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
        });
        await emailOutboxRepository.insertEmails(tx, [
          {
            bookingId: id,
            type: 'TICKET_CANCELLED',
            toEmail: locked.user.email,
            sendAfter: now(),
          },
        ]);
      },
    );

    const { tripId } = await bookingRepository.findTripId(prisma, id);
    events.emit('seats.changed', { tripId });
  }

  /**
   * WHY first the money and then our row: when the server stops in between, the
   * next run asks the company again with the same number, and it does not pay
   * twice. The other way round, the user could lose the money.
   */
  async function payOne({ id, amountPaisa, payment }) {
    const { provider, valId, booking } = payment;
    await refundGateway.payBack({ refundId: id, provider, valId, amountPaisa });

    await prisma.$transaction(async (tx) => {
      if (await refundRepository.markRefundPaid(tx, id, now())) {
        await emailOutboxRepository.insertEmails(tx, [
          {
            bookingId: booking.id,
            type: 'REFUND_PAID',
            toEmail: booking.user.email,
            sendAfter: now(),
          },
        ]);
      }
    });
  }

  /**
   * Pays out the refunds whose time has come, also the ones after a late or second
   * payment (BR-15). A job calls it every minute.
   */
  async function payDue() {
    const refunds = await refundRepository.findDueRefunds(prisma, {
      createdUntil: new Date(now() - REFUND_PAYOUT_MINUTES * MINUTE_MS),
      limit: MAX_PAYOUTS_PER_RUN,
    });

    for (const refund of refunds) {
      try {
        await payOne(refund);
      } catch (error) {
        // One problem must not stop the others. This one waits for the next run.
        logger.error(`Refund ${refund.id} was not paid out:`, error);
      }
    }
  }

  return { cancel, payDue, requestCode };
}

module.exports = { createRefundService };
