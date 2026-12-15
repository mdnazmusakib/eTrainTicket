const { randomBytes } = require('node:crypto');

const {
  ConflictError,
  NotFoundError,
  PaymentNotStartedError,
  SeatsGoneError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');

const MINUTE = 60 * 1000;

// Beginner version: everything in one file, one step after the other.
function createPaymentService({
  prisma,
  bookingLifecycle,
  gateway,
  events,
  now,
}) {
  async function start(userId, bookingId, key) {
    // 1. Did we see this key before? Then give the same answer.
    const oldPayment = await prisma.payment.findFirst({
      where: { bookingId: bookingId, idempotencyKey: key },
      include: { booking: true },
    });
    if (oldPayment && oldPayment.booking.userId !== userId) {
      throw new NotFoundError('There is no such booking.');
    }

    let payment = oldPayment;
    let isNew = false;
    let newBooking = null;

    // 2. If not, lock the booking and save a new payment.
    if (!payment) {
      payment = await bookingLifecycle.withOwnHold(
        userId,
        bookingId,
        async (tx, booking) => {
          const openPayment = await tx.payment.findFirst({
            where: {
              bookingId: bookingId,
              OR: [{ idempotencyKey: key }, { status: 'PENDING' }],
            },
          });
          if (openPayment) {
            return openPayment;
          }

          const changes = {};
          if (!booking.paymentStartedAt) {
            changes.paymentStartedAt = now();
            changes.expiresAt = new Date(
              booking.expiresAt.getTime() + 2 * MINUTE,
            );
          } else if (booking.expiresAt.getTime() - 1 * MINUTE <= now()) {
            throw new ConflictError(
              'TOO_LATE_TO_PAY',
              'There is not enough time left for a payment. Please choose your seats again.',
            );
          }
          await bookingLifecycle.transition(
            tx,
            booking,
            'PENDING_PAYMENT',
            changes,
          );

          const tickets = await tx.bookingSeat.findMany({
            where: { bookingId: bookingId },
          });
          let amountPaisa = 0;
          for (const ticket of tickets) {
            amountPaisa += ticket.basePaisa + ticket.serviceChargePaisa;
          }

          isNew = true;
          newBooking = { ...booking, ...changes };
          return tx.payment.create({
            data: {
              bookingId: bookingId,
              idempotencyKey: key,
              tranId: randomBytes(12).toString('hex'),
              amountPaisa: amountPaisa,
              createdAt: now(),
            },
          });
        },
      );
    }

    // 3. A new payment needs a payment page.
    if (isNew) {
      events.emit('hold.saved', newBooking);
      try {
        const url = await gateway.createSession({
          tranId: payment.tranId,
          amountPaisa: payment.amountPaisa,
          closesAt: new Date(newBooking.expiresAt.getTime() - 1 * MINUTE),
          returnUrl: `/bookings/${bookingId}?payment=return`,
        });
        await prisma.payment.update({
          where: { id: payment.id },
          data: { gatewayUrl: url },
        });
        return url;
      } catch (error) {
        console.error('The payment page could not be opened:', error);
        await endWithoutMoney(payment, 'NOT_STARTED');
        throw new PaymentNotStartedError();
      }
    }

    // 4. An old payment: the other request may still be waiting for the page.
    for (let i = 0; i < 20; i++) {
      const fresh = await prisma.payment.findUnique({
        where: { id: payment.id },
      });
      if (fresh.gatewayUrl) {
        return fresh.gatewayUrl;
      }
      if (fresh.status !== 'PENDING') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new PaymentNotStartedError();
  }

  async function endWithoutMoney(payment, status) {
    await prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(
        tx,
        payment.bookingId,
      );
      const fresh = await tx.payment.findUnique({ where: { id: payment.id } });
      if (fresh.status !== 'PENDING') {
        return;
      }
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: status, finishedAt: now() },
      });
      if (booking.status === 'PENDING_PAYMENT' && booking.expiresAt > now()) {
        await bookingLifecycle.transition(tx, booking, 'HELD');
      }
    });
  }

  async function settle(tranId) {
    const payment = await prisma.payment.findUnique({
      where: { tranId: tranId },
    });
    if (!payment) {
      return null;
    }
    if (payment.status === 'PAID' || payment.status === 'REFUNDED') {
      return payment.status;
    }

    const result = await gateway.findResult(tranId);
    if (result.status === 'FAILED' || result.status === 'CANCELLED') {
      await endWithoutMoney(payment, result.status);
    }
    if (result.status !== 'PAID') {
      return result.status;
    }

    if (
      result.tranId !== payment.tranId ||
      result.amountPaisa !== payment.amountPaisa ||
      result.currency !== 'BDT'
    ) {
      console.error(`Payment ${tranId} does not fit to our booking.`);
      return 'PAID';
    }

    const sameNumber = await prisma.payment.findUnique({
      where: { valId: result.valId },
    });
    if (sameNumber && sameNumber.id !== payment.id) {
      console.error(`Payment ${tranId} has the number of another payment.`);
      return 'PAID';
    }

    let seatsAreGone = false;
    for (let round = 1; round <= 2; round++) {
      try {
        await prisma.$transaction(async (tx) => {
          const booking = await bookingRepository.lockBooking(
            tx,
            payment.bookingId,
          );
          const fresh = await tx.payment.findUnique({
            where: { id: payment.id },
          });
          if (fresh.status === 'PAID' || fresh.status === 'REFUNDED') {
            return;
          }

          let reason = null;
          if (booking.status === 'CONFIRMED') {
            reason = 'SECOND_PAYMENT';
          } else if (booking.status === 'CANCELLED') {
            reason = 'RELEASED';
          } else if (seatsAreGone) {
            reason = 'LATE_PAYMENT_NO_SEAT';
          }

          if (!reason) {
            if (booking.status === 'HELD') {
              await bookingLifecycle.transition(tx, booking, 'PENDING_PAYMENT');
              booking.status = 'PENDING_PAYMENT';
            }
            await bookingLifecycle.transition(tx, booking, 'CONFIRMED');
          }
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: reason ? 'REFUNDED' : 'PAID',
              valId: result.valId,
              finishedAt: now(),
            },
          });
          if (reason) {
            await tx.refund.create({
              data: {
                paymentId: payment.id,
                reason: reason,
                amountPaisa: payment.amountPaisa,
                createdAt: now(),
              },
            });
          }
        });
        break;
      } catch (error) {
        if (!(error instanceof SeatsGoneError)) {
          throw error;
        }
        // The first transaction took everything back. The second one saves the refund.
        seatsAreGone = true;
      }
    }

    const { tripId } = await prisma.booking.findUnique({
      where: { id: payment.bookingId },
    });
    events.emit('seats.changed', { tripId: tripId });
    return 'PAID';
  }

  async function checkOpenPayments() {
    const payments = await prisma.payment.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lte: new Date(now().getTime() - 1 * MINUTE) },
      },
    });

    for (const payment of payments) {
      try {
        if (!payment.gatewayUrl) {
          await endWithoutMoney(payment, 'NOT_STARTED');
          continue;
        }
        const status = await settle(payment.tranId);
        const age = now() - payment.createdAt;
        if (status === 'PENDING' && age >= 24 * 60 * MINUTE) {
          await endWithoutMoney(payment, 'CANCELLED');
        }
      } catch (error) {
        console.error(`Payment ${payment.tranId} could not be checked:`, error);
      }
    }
  }

  return { checkOpenPayments, settle, start };
}

module.exports = { createPaymentService };
