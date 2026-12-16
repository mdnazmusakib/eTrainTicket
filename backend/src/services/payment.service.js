const { randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');

const {
  PAYMENT_CHECK_HOURS,
  PAYMENT_RECHECK_HOURS,
  RATE_LIMITS,
} = require('../config/business');
const { createCompanyPause } = require('../lib/companyPause');
const {
  ConflictError,
  NoAnswerError,
  NotFoundError,
  PaymentNotStartedError,
  SeatsGoneError,
  TooManyRequestsError,
  ValidationError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');
const tripRepository = require('../repositories/trip.repository');
const upgradeRepository = require('../repositories/upgrade.repository');
const { createPayables, getClosingTime } = require('./payables');
const { logger } = require('../lib/logger');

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

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * MINUTE_MS);

/** A company that is down is no bug of ours, so one sentence is enough. */
const toLog = (error) =>
  error instanceof NoAnswerError ? error.message : error;

/**
 * @typedef {import('@prisma/client').Payment} Payment
 * @typedef {import('./payables').Target} Target
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 */

/**
 * Creates the service that takes money for bookings (R10), and for the change to a
 * seat (BR-22). What is different for the two is in payables.js.
 *
 * WHY the payment service is never asked inside a transaction: a slow answer
 * would keep a lock and a database connection, and all other users wait (AD-51).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {ReturnType<import('../adapters/payment/createPaymentGateways').createPaymentGateways>} needs.gateways by the name of the company
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {ReturnType<import('../lib/rateLimiter').createRateLimiter>} needs.rateLimiter
 * @param {() => Date} needs.now
 */
function createPaymentService({
  prisma,
  bookingLifecycle,
  seatUpgradeService,
  gateways,
  events,
  rateLimiter,
  now,
}) {
  const pause = createCompanyPause({ now });
  const payables = createPayables({
    prisma,
    bookingLifecycle,
    seatUpgradeService,
    now,
  });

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
   * @template T
   * @param {(tx: Tx, item: object, fresh: Payment) => Promise<T>} work item = what the payment is for
   * @returns {Promise<T>}
   */
  function withLock(payment, work) {
    return prisma.$transaction(async (tx) => {
      const item = await payables.of(payment).lock(tx, payment);

      return work(tx, item, await paymentRepository.findById(tx, payment.id));
    });
  }

  /**
   * Saves a new payment, or finds the one that this request must not repeat.
   *
   * @param {number} userId
   * @param {Target} target
   * @param {{ idempotencyKey: string, provider: string }} choice
   * @returns {Promise<{ payment: Payment, expiresAt?: Date }>} expiresAt only for a new one: the end of the hold
   * @throws {ConflictError} when the user may still pay with another company. Two open pages could take the money twice.
   */
  function savePayment(userId, target, { idempotencyKey, provider }) {
    const payable = payables.of(target);

    return payable.withOwn(userId, target, async (tx, item) => {
      const existing = await paymentRepository.findReusable(
        tx,
        target,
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

      const expiresAt = await payable.begin(tx, item);
      const payment = await paymentRepository.insertPayment(tx, {
        ...target,
        idempotencyKey,
        provider,
        // Nobody can guess it. SSLCommerz allows at most 30 characters.
        tranId: randomBytes(12).toString('hex'),
        amountPaisa: await payable.getPrice(tx, item),
        createdAt: now(),
      });
      return { payment, expiresAt };
    });
  }

  /**
   * @returns {Promise<string>} the address of the new payment page
   * @throws {PaymentNotStartedError} when the payment service does not answer
   */
  async function openPage(payment, expiresAt, ip) {
    const { provider, bookingId } = payment;
    const payable = payables.of(payment);
    const gateway = gateways[provider];
    try {
      const order = await paymentRepository.findOrder(prisma, bookingId);
      const { url, reference } = await gateway.createSession({
        tranId: payment.tranId,
        amountPaisa: payment.amountPaisa,
        closesAt: getClosingTime(expiresAt),
        returnUrl: `${payable.getPage(bookingId)}?payment=return`,
        customer: { ...order.user, ip },
        productName: payable.writeName(order),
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
      logger.error(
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
  async function leaveOtherCompany(userId, target, provider) {
    const open = await paymentRepository.findOpenElsewhere(prisma, {
      ...target,
      userId,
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
      logger.error(`Payment ${open.tranId} was not checked:`, toLog(error));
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
   * @param {number | null} [upgradeId] to pay for a change to a seat, and not for the ticket
   * @returns {Promise<string>} the address of the payment page
   * @throws {NotFoundError | ConflictError | PaymentNotStartedError | ValidationError}
   */
  async function start(
    userId,
    bookingId,
    { idempotencyKey, provider, ip },
    upgradeId = null,
  ) {
    const target = { bookingId, upgradeId };
    if (!gateways[provider]) {
      throw new ValidationError({ provider: 'is not available' });
    }
    const answered = await paymentRepository.findByKey(prisma, {
      ...target,
      userId,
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
        ...target,
        userId,
        provider,
      }))
    ) {
      throw new PaymentNotStartedError(gateways[provider].name);
    }
    await leaveOtherCompany(userId, target, provider);

    const { payment, expiresAt } = await savePayment(userId, target, {
      idempotencyKey,
      provider,
    });
    if (!expiresAt) {
      return waitForPage(payment);
    }
    if (!upgradeId) {
      const { tripId } = await bookingRepository.findTripId(prisma, bookingId);
      events.emit('hold.saved', { tripId, expiresAt });
    }
    return openPage(payment, expiresAt, ip);
  }

  /**
   * The passenger pays for the seat that is held for the change (BR-22).
   *
   * @param {number} userId
   * @param {number} bookingId
   * @param {object} choice like in start()
   */
  async function startForUpgrade(userId, bookingId, choice) {
    const upgrade = await upgradeRepository.findNewest(prisma, bookingId);
    if (!upgrade) {
      throw new NotFoundError('No seat is held for this ticket.');
    }
    // start() checks the owner, and if the seat is still held.
    return start(userId, bookingId, choice, upgrade.id);
  }

  /**
   * The user can try again while there is time (BR-15).
   *
   * @param {Payment} payment
   * @param {'FAILED' | 'CANCELLED' | 'NOT_STARTED'} status
   */
  function endWithoutMoney(payment, status) {
    return withLock(payment, async (tx, item, fresh) => {
      if (fresh.status !== 'PENDING') {
        return;
      }
      await paymentRepository.updatePayment(tx, payment.id, {
        status,
        finishedAt: now(),
      });
      await payables.of(payment).letTryAgain(tx, item);
    });
  }

  /**
   * The money is here. It pays for the ticket or the seat, or it goes back.
   *
   * @param {Payment} payment
   * @param {string} valId
   * @param {import('@prisma/client').RefundReason} [refundReason] when we already know that it cannot pay for it
   * @returns {Promise<boolean>} true only for the one message that has paid for it
   */
  function takeMoney(payment, valId, refundReason) {
    return withLock(payment, async (tx, item, fresh) => {
      if (hasMoney(fresh)) {
        return false;
      }
      const payable = payables.of(payment);
      const trip = await tripRepository.lockTrip(tx, item.booking.tripId);
      const reason = payable.getRefundReason(item, trip) ?? refundReason;
      const finishedAt = now();

      if (!reason) {
        await payable.confirm(tx, item);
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
        await payable.letTryAgain(tx, item);
      }

      return !reason;
    });
  }

  /**
   * @param {Payment} payment
   * @param {{ valId: string, isRisky?: boolean }} result
   */
  async function takeMoneyOrRefund(payment, { valId, isRisky }) {
    let isPaid = false;
    try {
      isPaid = await takeMoney(
        payment,
        valId,
        isRisky ? 'RISKY_PAYMENT' : undefined,
      );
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
    if (isPaid) {
      await payables.of(payment).afterPaid(payment.bookingId);
    }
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
        logger.error(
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
   * @returns {Promise<string | null>} the page that shows the result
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
        logger.error(`Payment ${tranId} was not checked:`, toLog(error));
      }
    }
    return `${payables.of(payment).getPage(payment.bookingId)}?payment=return`;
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

    const { expiresAt } = payment.upgrade ?? payment.booking;
    // Nobody has tried to pay, and the time is over.
    const isLeft = status === 'NOT_TRIED' && getClosingTime(expiresAt) <= now();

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
        logger.error(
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
    startForUpgrade,
  };
}

module.exports = { createPaymentService };
