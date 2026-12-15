const { randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');

const {
  PAYMENT_CHECK_HOURS,
  PAYMENT_CLOSE_MINUTES,
  PAYMENT_EXTRA_MINUTES,
} = require('../config/business');
const {
  ConflictError,
  PaymentNotStartedError,
  SeatsGoneError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const CURRENCY = 'BDT';

/** How long a second request waits for the payment page of the first one. */
const PAGE_WAIT = { tries: 20, pauseMs: 250 };

/** This money is already counted. FAILED is not here: money may still come. */
const hasMoney = ({ status }) => ['PAID', 'REFUNDED'].includes(status);

/** Bookings that cannot take money any more -> why it goes back. */
const REFUND_REASONS = Object.freeze({
  CONFIRMED: 'SECOND_PAYMENT',
  CANCELLED: 'RELEASED',
});

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * MINUTE_MS);

/** The payment page closes before the seats are free again (BR-09). */
const getClosingTime = ({ expiresAt }) =>
  addMinutes(expiresAt, -PAYMENT_CLOSE_MINUTES);

/**
 * @typedef {import('@prisma/client').Payment} Payment
 * @typedef {import('./bookingLifecycle.service').LockedBooking} LockedBooking
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * Creates the service that takes money for bookings (R10).
 *
 * WHY the payment service is never asked inside a transaction: a slow answer
 * would keep a lock and a database connection, and all other users wait (AD-51).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {import('../adapters/payment/testGateway').PaymentGateway} needs.gateway
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createPaymentService({
  prisma,
  bookingLifecycle,
  gateway,
  events,
  now,
}) {
  /**
   * Locks the booking, and reads the payment again after the lock. So two equal
   * messages come one after the other, and the second one sees the result of the
   * first one.
   *
   * @param {Payment} payment
   * @param {(tx: Tx, booking: LockedBooking, fresh: Payment) => Promise<void>} work
   */
  function withLock({ id, bookingId }, work) {
    return prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(tx, bookingId);
      await work(tx, booking, await paymentRepository.findById(tx, id));
    });
  }

  /**
   * Only the first start adds time (BR-09). With 2 more minutes after every
   * failed try, someone could keep a seat forever.
   *
   * @throws {ConflictError} when the payment page would already be closed
   */
  function getPaymentTime(booking) {
    if (!booking.paymentStartedAt) {
      return {
        paymentStartedAt: now(),
        // Added to the old end, not to "now": waiting before the click gives
        // nobody more time.
        expiresAt: addMinutes(booking.expiresAt, PAYMENT_EXTRA_MINUTES),
      };
    }
    if (getClosingTime(booking) <= now()) {
      throw new ConflictError(
        'TOO_LATE_TO_PAY',
        'There is not enough time left for a payment. Please choose your seats again.',
      );
    }
    return {};
  }

  /** Saves a new payment, or finds the one that this request must not repeat. */
  function savePayment(userId, bookingId, idempotencyKey) {
    return bookingLifecycle.withOwnHold(
      userId,
      bookingId,
      async (tx, booking) => {
        const existing = await paymentRepository.findReusable(
          tx,
          bookingId,
          idempotencyKey,
        );
        if (existing) {
          return { payment: existing };
        }

        const changes = getPaymentTime(booking);
        await bookingLifecycle.transition(
          tx,
          booking,
          'PENDING_PAYMENT',
          changes,
        );
        const payment = await paymentRepository.insertPayment(tx, {
          bookingId,
          idempotencyKey,
          // Nobody can guess it. SSLCommerz allows at most 30 characters.
          tranId: randomBytes(12).toString('hex'),
          amountPaisa: await paymentRepository.sumPrice(tx, bookingId),
          createdAt: now(),
        });
        return { payment, startedBooking: { ...booking, ...changes } };
      },
    );
  }

  /**
   * @returns {Promise<string>} the address of the new payment page
   * @throws {PaymentNotStartedError} when the payment service does not answer
   */
  async function openPage(payment, booking) {
    try {
      const gatewayUrl = await gateway.createSession({
        tranId: payment.tranId,
        amountPaisa: payment.amountPaisa,
        closesAt: getClosingTime(booking),
        returnUrl: `/bookings/${booking.id}?payment=return`,
      });
      await paymentRepository.updatePayment(prisma, payment.id, { gatewayUrl });
      return gatewayUrl;
    } catch (error) {
      console.error(`Payment ${payment.tranId} has no page:`, error);
      await endWithoutMoney(payment, 'NOT_STARTED');
      throw new PaymentNotStartedError();
    }
  }

  /** Another request has started this payment, maybe a moment ago. */
  async function waitForPage({ id }) {
    for (let i = 0; i < PAGE_WAIT.tries; i += 1) {
      const { gatewayUrl, status } = await paymentRepository.findById(
        prisma,
        id,
      );
      if (gatewayUrl) {
        return gatewayUrl;
      }
      if (status !== 'PENDING') {
        break;
      }
      await sleep(PAGE_WAIT.pauseMs);
    }
    throw new PaymentNotStartedError();
  }

  /**
   * The user wants to pay (R10.1). The same key always gets the same answer
   * (R10.3), and a second tab gets the page that is already open.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @param {string} idempotencyKey a new one for every try, made by the website
   * @returns {Promise<string>} the address of the payment page
   * @throws {NotFoundError | ConflictError | PaymentNotStartedError}
   */
  async function start(userId, bookingId, idempotencyKey) {
    const answered = await paymentRepository.findByKey(prisma, {
      userId,
      bookingId,
      idempotencyKey,
    });
    if (answered) {
      return waitForPage(answered);
    }

    const { payment, startedBooking } = await savePayment(
      userId,
      bookingId,
      idempotencyKey,
    );
    if (!startedBooking) {
      return waitForPage(payment);
    }
    events.emit('hold.saved', startedBooking);
    return openPage(payment, startedBooking);
  }

  /**
   * The user can try again while there is time (BR-15).
   *
   * @param {Payment} payment
   * @param {'FAILED' | 'CANCELLED' | 'NOT_STARTED'} status
   */
  function endWithoutMoney(payment, status) {
    return withLock(payment, async (tx, booking, fresh) => {
      if (fresh.status !== 'PENDING') {
        return;
      }
      await paymentRepository.updatePayment(tx, payment.id, {
        status,
        finishedAt: now(),
      });
      // After the end, the booking only waits for the job that ends it.
      if (booking.status === 'PENDING_PAYMENT' && booking.expiresAt > now()) {
        await bookingLifecycle.transition(tx, booking, 'HELD');
      }
    });
  }

  /** @throws {SeatsGoneError} when the time was over, and the seats are gone */
  async function confirm(tx, booking) {
    if (booking.status === 'HELD') {
      // The payment service said "failed" first, and "paid" later.
      await bookingLifecycle.transition(tx, booking, 'PENDING_PAYMENT');
      booking = { ...booking, status: 'PENDING_PAYMENT' };
    }
    await bookingLifecycle.transition(tx, booking, 'CONFIRMED');
  }

  /**
   * The money is here. It pays for the booking, or it goes back.
   *
   * @param {Payment} payment
   * @param {string} valId
   * @param {import('@prisma/client').RefundReason} [refundReason] when we already know that it cannot pay for the booking
   */
  function takeMoney(payment, valId, refundReason) {
    return withLock(payment, async (tx, booking, fresh) => {
      if (hasMoney(fresh)) {
        return;
      }
      const reason = REFUND_REASONS[booking.status] ?? refundReason;
      const finishedAt = now();

      if (!reason) {
        await confirm(tx, booking);
      }
      await paymentRepository.updatePayment(tx, payment.id, {
        status: reason ? 'REFUNDED' : 'PAID',
        valId,
        finishedAt,
      });
      if (reason) {
        await paymentRepository.insertRefund(tx, {
          paymentId: payment.id,
          reason,
          amountPaisa: payment.amountPaisa,
          createdAt: finishedAt,
        });
      }
    });
  }

  /** @param {Payment} payment @param {string} valId */
  async function takeMoneyOrRefund(payment, valId) {
    try {
      await takeMoney(payment, valId);
    } catch (error) {
      if (!(error instanceof SeatsGoneError)) {
        throw error;
      }
      // The first transaction took back all its steps. The refund needs a new one.
      await takeMoney(payment, valId, 'LATE_PAYMENT_NO_SEAT');
    }
    const { tripId } = await bookingRepository.findTripId(
      prisma,
      payment.bookingId,
    );
    events.emit('seats.changed', { tripId });
  }

  /**
   * Looks what has become of a payment, and acts (R10.4, R10.7). The message of
   * the payment service, and the job, call it.
   *
   * WHY it gets only a number: a message from outside can be false, or come
   * twice. It is only a reason to ask the payment service ourselves (AD-52).
   *
   * @param {string} tranId
   * @returns {Promise<string | null>} what the payment service says; null for an unknown payment
   */
  async function settle(tranId) {
    const payment = await paymentRepository.findByTranId(prisma, tranId);
    if (!payment) {
      return null;
    }
    if (hasMoney(payment)) {
      return 'PAID';
    }

    const result = await gateway.findResult(tranId);
    if (['FAILED', 'CANCELLED'].includes(result.status)) {
      await endWithoutMoney(payment, result.status);
    }
    if (result.status === 'PAID') {
      const isOurs =
        result.tranId === tranId &&
        result.amountPaisa === payment.amountPaisa &&
        result.currency === CURRENCY;
      if (isOurs) {
        await takeMoneyOrRefund(payment, result.valId);
      } else {
        // It stays open, so the job reports it again until a person looks.
        console.error(
          `Payment ${tranId} is paid, but the number, amount or currency is wrong.`,
        );
      }
    }
    return result.status;
  }

  /** @param {Payment} payment */
  async function checkOne(payment) {
    if (!payment.gatewayUrl) {
      // The server stopped before it got the page. Nobody could pay.
      await endWithoutMoney(payment, 'NOT_STARTED');
      return;
    }
    const status = await settle(payment.tranId);
    const isOld = now() - payment.createdAt >= PAYMENT_CHECK_HOURS * HOUR_MS;

    if (status === 'PENDING' && isOld) {
      await endWithoutMoney(payment, 'CANCELLED');
    }
  }

  /**
   * Asks for every payment without a result (R10.5). The first minute belongs to
   * the normal message.
   */
  async function checkOpenPayments() {
    const payments = await paymentRepository.findOpen(
      prisma,
      addMinutes(now(), -1),
    );

    for (const payment of payments) {
      try {
        await checkOne(payment);
      } catch (error) {
        // One problem must not stop the others. The next run tries again.
        console.error(`Payment ${payment.tranId} was not checked:`, error);
      }
    }
  }

  return { checkOpenPayments, settle, start };
}

module.exports = { createPaymentService };
