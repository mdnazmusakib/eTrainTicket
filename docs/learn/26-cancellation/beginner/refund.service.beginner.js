// Study snapshot of P7 part 1 (2026-12-16). Not maintained, not imported by the app.

// Beginner version: one step after the other, without a transaction and without a
// lock. One user who clicks once gets the right result. Two clicks at the same
// moment, or an error in the middle, do not.
const { getCancellation } = require('../domain/refundPolicy');
const { ConflictError, NotFoundError, WrongCodeError } = require('../lib/errors');
const { cancelSms } = require('../lib/messages');
const { describeBooking } = require('../domain/bookingDetails');
const bookingRepository = require('../repositories/booking.repository');

function createRefundService({
  prisma,
  bookingLifecycle,
  oneTimeCodeService,
  smsSender,
  refundGateway,
  events,
  now,
}) {
  async function check(userId, id) {
    const booking = await bookingRepository.findBooking(prisma, userId, id);
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }
    if (booking.status !== 'CONFIRMED') {
      const message = booking.pnr
        ? 'This ticket is already cancelled.'
        : 'Only paid tickets can be cancelled.';
      throw new ConflictError('NOT_A_TICKET', message);
    }
    const quote = getCancellation(booking, now());
    if (quote.phase !== 'OPEN') {
      throw new ConflictError(quote.phase, 'This ticket cannot be cancelled.');
    }
    return { booking, quote };
  }

  async function requestCode(userId, id) {
    const { booking, quote } = await check(userId, id);
    await oneTimeCodeService.send({
      userId,
      purpose: 'CANCEL_BOOKING',
      newValue: String(id),
      deliver: async (code) => {
        const text = cancelSms({ ...describeBooking(booking), ...quote, code });
        await smsSender.send({ userId, phone: booking.user.phone, text });
      },
    });
  }

  async function cancel(userId, id, { code, refundPaisa }) {
    const { booking, quote } = await check(userId, id);
    if (quote.refundPaisa !== refundPaisa) {
      throw new ConflictError('REFUND_CHANGED', 'The refund has changed.');
    }

    // Step 1: the code
    await oneTimeCodeService.use(
      { userId, purpose: 'CANCEL_BOOKING', code },
      async (tx, savedId) => {
        if (savedId !== String(id)) {
          throw new WrongCodeError();
        }
      },
    );
    // Step 2: the booking and the seats
    const locked = await bookingRepository.lockBooking(prisma, id);
    await bookingLifecycle.transition(prisma, locked, 'CANCELLED');
    // Step 3: the refund. When this fails, the ticket is gone, and the money too.
    const payment = await prisma.payment.findFirst({
      where: { bookingId: id, status: 'PAID' },
    });
    await prisma.refund.create({
      data: {
        paymentId: payment.id,
        reason: 'CANCELLED_BY_USER',
        amountPaisa: quote.refundPaisa,
        deductionPaisa: quote.deductionPaisa,
        createdAt: now(),
      },
    });
    // Step 4: the email
    await prisma.emailOutbox.create({
      data: {
        bookingId: id,
        type: 'TICKET_CANCELLED',
        toEmail: locked.user.email,
        sendAfter: now(),
      },
    });
    events.emit('seats.changed', { tripId: booking.trip.id });
  }

  async function payDue() {
    const refunds = await prisma.refund.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lte: new Date(now() - 10 * 60 * 1000) },
      },
      include: { payment: { include: { booking: { include: { user: true } } } } },
    });
    for (const refund of refunds) {
      const { provider, valId, booking } = refund.payment;
      await refundGateway.payBack({
        refundId: refund.id,
        provider,
        valId,
        amountPaisa: refund.amountPaisa,
      });
      await prisma.refund.update({
        where: { id: refund.id },
        data: { status: 'PAID', paidAt: now() },
      });
      await prisma.emailOutbox.create({
        data: {
          bookingId: booking.id,
          type: 'REFUND_PAID',
          toEmail: booking.user.email,
          sendAfter: now(),
        },
      });
    }
  }

  return { cancel, payDue, requestCode };
}

module.exports = { createRefundService };
