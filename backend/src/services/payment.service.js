const { randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');

const {
  PAYMENT_CHECK_HOURS,
  PAYMENT_CLOSE_MINUTES,
  PAYMENT_EXTRA_MINUTES,
  PAYMENT_RECHECK_HOURS,
  RATE_LIMITS,
} = require('../config/business');
const { createCompanyPause } = require('../lib/companyPause');
const {
  ConflictError,
  NoAnswerError,
  PaymentNotStartedError,
  SeatsGoneError,
  TooManyRequestsError,
  ValidationError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');
const tripRepository = require('../repositories/trip.repository');

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const CURRENCY = 'BDT';

/**
 * How long a second request waits for the payment page of the first one: a bit
 * longer than the payment company may need.
 */
const PAGE_WAIT = { tries: 44, pauseMs: 250 };

/** This money is already counted. FAILED is not here: money may still come. */
const hasMoney = ({ status }) => ['PAID', 'REFUNDED'].includes(status);

/**
 * Why a booking cannot take money any more, or undefined.
 *
 * @param {LockedBooking} booking
 * @param {{ isCancelled: boolean, isRemoved: boolean }} trip
 */
function getRefundReason({ status, pnr }, { isCancelled, isRemoved }) {
  // It was paid before, also when the ticket is cancelled now.
  if (pnr) {
    return 'SECOND_PAYMENT';
  }
  if (isCancelled) {
    return 'CANCELLED_BY_RAILWAY';
  }
  if (status === 'CANCELLED') {
    return 'RELEASED';
  }
  // The organizer removes a day only after the time of this booking was over.
  return isRemoved ? 'LATE_PAYMENT_NO_SEAT' : undefined;
}

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * MINUTE_MS);

/** A company that is down is no bug of ours, so one sentence is enough. */
const toLog = (error) =>
  error instanceof NoAnswerError ? error.message : error;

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
 * @param {ReturnType<import('../adapters/payment/createPaymentGateways').createPaymentGateways>} needs.gateways by the name of the company
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 * @param {() => Date} needs.now
 */
function createPaymentService({
  prisma,
  bookingLifecycle,
  gateways,
  events,
  rateLimiter,
  now,
}) {
  const pause = createCompanyPause({ now });

  /**
   * WHY nobody is paused when all are down: the user must be able to try. After
   * a failed try, the hold does not count as unpaid (BR-32).
   *
   * @returns {{ providers: string[], unavailable: string[] }} all companies, the
   *   suggestion first, and the ones that do not answer right now
   */
  function listProviders() {
    const providers = Object.keys(gateways);
    const paused = providers.filter(pause.isPaused);
    return {
      providers,
      unavailable: paused.length < providers.length ? paused : [],
    };
  }

  /** @param {Payment} payment */
  function askCompany({ provider, tranId, reference }) {
    const gateway = gateways[provider];
    if (!gateway) {
      throw new Error(`There are no settings for ${provider}.`);
    }
    return gateway.findResult({ tranId, reference });
  }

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

  /**
   * Saves a new payment, or finds the one that this request must not repeat.
   *
   * @throws {ConflictError} when the user may still pay with another company. Two open pages could take the money twice.
   */
  function savePayment(userId, bookingId, { idempotencyKey, provider }) {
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
          if (
            existing.idempotencyKey !== idempotencyKey &&
            existing.provider !== provider
          ) {
            throw new ConflictError(
              'PAYMENT_IN_PROGRESS',
              'Your other payment is still being checked. Please wait a moment, and do not pay twice.',
            );
          }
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
          provider,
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
  async function openPage(payment, booking, ip) {
    const { provider } = payment;
    const gateway = gateways[provider];
    try {
      const { user, trip, _count } = await paymentRepository.findOrder(
        prisma,
        booking.id,
      );
      const { number, nameEn } = trip.train;
      const { url, reference } = await gateway.createSession({
        tranId: payment.tranId,
        amountPaisa: payment.amountPaisa,
        closesAt: getClosingTime(booking),
        returnUrl: `/bookings/${booking.id}?payment=return`,
        customer: { ...user, ip },
        productName: `Train ticket: ${nameEn} (${number}), tickets: ${_count.seats}`,
      });
      pause.clear(provider);
      await paymentRepository.updatePayment(prisma, payment.id, {
        gatewayUrl: url,
        reference,
      });
      return url;
    } catch (error) {
      if (error instanceof NoAnswerError) {
        pause.addMiss(provider);
      }
      await endWithoutMoney(payment, 'NOT_STARTED');
      console.error(
        `Payment ${payment.tranId} has no page. The seats are still held.`,
        toLog(error),
      );
      throw new PaymentNotStartedError(gateway.name);
    }
  }

  /** Another request has started this payment, maybe a moment ago. */
  async function waitForPage({ id, provider }) {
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
    throw new PaymentNotStartedError(gateways[provider]?.name ?? provider);
  }

  /**
   * The user has an open page of one company, and now chooses another one. The
   * old page is given up when nobody has paid there. Money that still comes
   * there is found by the job, and goes back.
   */
  async function leaveOtherCompany(userId, bookingId, provider) {
    const open = await paymentRepository.findOpenElsewhere(prisma, {
      userId,
      bookingId,
      provider,
    });
    if (!open) {
      return;
    }
    try {
      if ((await settle(open.tranId)) === 'NOT_TRIED') {
        await endWithoutMoney(open, 'CANCELLED');
      }
    } catch (error) {
      // We know nothing, so the payment stays open and savePayment refuses.
      console.error(`Payment ${open.tranId} was not checked:`, toLog(error));
    }
  }

  /**
   * The user wants to pay (R10.1). The same key always gets the same answer
   * (R10.3), and a second tab gets the page that is already open.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @param {object} choice
   * @param {string} choice.idempotencyKey a new one for every try, made by the website
   * @param {import('@prisma/client').PaymentProvider} choice.provider
   * @param {string} choice.ip of the user, only passed on to the company
   * @returns {Promise<string>} the address of the payment page
   * @throws {NotFoundError | ConflictError | PaymentNotStartedError | ValidationError}
   */
  async function start(userId, bookingId, { idempotencyKey, provider, ip }) {
    if (!gateways[provider]) {
      throw new ValidationError({ provider: 'is not available' });
    }
    const answered = await paymentRepository.findByKey(prisma, {
      userId,
      bookingId,
      idempotencyKey,
    });
    if (answered) {
      return waitForPage(answered);
    }
    // Before we leave the other company: its page may still work. An open page of
    // this company is fine, because we don't need a new one.
    if (
      listProviders().unavailable.includes(provider) &&
      !(await paymentRepository.hasOpenPage(prisma, {
        userId,
        bookingId,
        provider,
      }))
    ) {
      throw new PaymentNotStartedError(gateways[provider].name);
    }
    await leaveOtherCompany(userId, bookingId, provider);

    const { payment, startedBooking } = await savePayment(userId, bookingId, {
      idempotencyKey,
      provider,
    });
    if (!startedBooking) {
      return waitForPage(payment);
    }
    events.emit('hold.saved', startedBooking);
    return openPage(payment, startedBooking, ip);
  }

  /** The user can try again. After the end, the job ends the booking. */
  async function holdAgain(tx, booking) {
    if (booking.status === 'PENDING_PAYMENT' && booking.expiresAt > now()) {
      await bookingLifecycle.transition(tx, booking, 'HELD');
    }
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
      await holdAgain(tx, booking);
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
      const trip = await tripRepository.lockTrip(tx, booking.tripId);
      const reason = getRefundReason(booking, trip) ?? refundReason;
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
        await refundRepository.insertRefund(tx, {
          paymentId: payment.id,
          reason,
          amountPaisa: payment.amountPaisa,
          createdAt: finishedAt,
        });
        await holdAgain(tx, booking);
      }
    });
  }

  /**
   * @param {Payment} payment
   * @param {{ valId: string, isRisky?: boolean }} result
   */
  async function takeMoneyOrRefund(payment, { valId, isRisky }) {
    try {
      await takeMoney(payment, valId, isRisky ? 'RISKY_PAYMENT' : undefined);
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

    const result = await askCompany(payment);
    if (['FAILED', 'CANCELLED'].includes(result.status)) {
      await endWithoutMoney(payment, result.status);
    }
    if (result.status === 'PAID') {
      const isOurs =
        result.tranId === tranId &&
        result.amountPaisa === payment.amountPaisa &&
        result.currency === CURRENCY;
      if (isOurs) {
        await takeMoneyOrRefund(payment, result);
      } else {
        // It stays open, so the job reports it again until a person looks.
        console.error(
          `Payment ${tranId} is paid, but the number, amount or currency is wrong.`,
        );
      }
    }
    return result.status;
  }

  /**
   * A message has come from outside. Nobody is logged in there, so we ask the
   * company only some times per minute. The job does not need a message.
   *
   * @param {string} tranId
   * @returns {Promise<string | null>} like settle()
   * @throws {TooManyRequestsError}
   */
  async function receiveMessage(tranId) {
    const payment = await paymentRepository.findByTranId(prisma, tranId);
    if (!payment) {
      return null;
    }
    // WHY for the payment and not for the IP address: all messages of a company
    // come from one address, and many phones share one, too.
    await rateLimiter.hit(RATE_LIMITS.PAYMENT_RESULT, `payment:${payment.id}`);
    return settle(tranId);
  }

  /**
   * The browser of the user is back from the payment company.
   *
   * @param {string} tranId
   * @param {boolean} hasGivenUp the user comes from "failed" or "cancelled". We believe it only when nobody has tried to pay. Money that comes later still counts.
   * @returns {Promise<number | null>} the booking
   */
  async function finishReturn(tranId, hasGivenUp) {
    const payment = await paymentRepository.findByTranId(prisma, tranId);
    if (!payment) {
      return null;
    }
    try {
      const status = await receiveMessage(tranId);
      if (hasGivenUp && status === 'NOT_TRIED') {
        await endWithoutMoney(payment, 'CANCELLED');
      }
    } catch (error) {
      // The user must not see an error page now. The job asks again.
      if (!(error instanceof TooManyRequestsError)) {
        console.error(`Payment ${tranId} was not checked:`, toLog(error));
      }
    }
    return payment.bookingId;
  }

  /** @param {Payment} payment */
  async function checkOne(payment) {
    if (payment.status === 'PENDING' && !payment.gatewayUrl) {
      // The server stopped before it got the page. Nobody could pay.
      await endWithoutMoney(payment, 'NOT_STARTED');
      return;
    }
    const status = await settle(payment.tranId);
    const isOld = now() - payment.createdAt >= PAYMENT_CHECK_HOURS * HOUR_MS;

    // Nobody has tried to pay, and the time is over.
    const isLeft =
      status === 'NOT_TRIED' && getClosingTime(payment.booking) <= now();

    if (isLeft || (status === 'PENDING' && isOld)) {
      await endWithoutMoney(payment, 'CANCELLED');
    }
  }

  /**
   * Asks for every payment without a result (R10.5), and for a while also for
   * the ones that ended without money. The first minute belongs to the normal
   * message.
   */
  async function checkOpenPayments() {
    const payments = await paymentRepository.findToCheck(prisma, {
      createdUntil: addMinutes(now(), -1),
      endedAfter: addMinutes(now(), -PAYMENT_RECHECK_HOURS * 60),
    });

    for (const payment of payments) {
      try {
        await checkOne(payment);
      } catch (error) {
        // One problem must not stop the others. The next run tries again.
        console.error(
          `Payment ${payment.tranId} was not checked:`,
          toLog(error),
        );
      }
    }
  }

  return {
    checkOpenPayments,
    finishReturn,
    listProviders,
    receiveMessage,
    settle,
    start,
  };
}

module.exports = { createPaymentService };
