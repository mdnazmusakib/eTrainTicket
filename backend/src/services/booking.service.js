const {
  HOLD_MINUTES,
  MAX_TICKETS_PER_DAY,
  PAST_BOOKINGS_PER_PAGE,
  PAYMENT_CLOSE_MINUTES,
} = require('../config/business');
const {
  describeBooking,
  describePassenger,
} = require('../domain/bookingDetails');
const { isHold } = require('../domain/bookingStateMachine');
const { getFeedbackPhase } = require('../domain/feedback');
const { getWaitUntil } = require('../domain/holdWait');
const { getCancellation, isRefundable } = require('../domain/refundPolicy');
const { toServiceDate } = require('../domain/serviceDate');
const { getTrainPosition, isOnTrain } = require('../domain/trainPosition');
const { ConflictError, NotFoundError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const { TRANSACTION_OPTIONS } = require('./seatSale.service');

const MINUTE_MS = 60_000;

/**
 * Creates the service for the bookings of a user (R3, R4, R7, R8).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./seatSale.service').createSeatSale>} needs.seatSale
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createBookingService({
  prisma,
  seatSale,
  bookingLifecycle,
  events,
  now,
}) {
  /** The booking as the user sees it. */
  function toBookingInfo(booking) {
    const { id, status, classCode, expiresAt, pnr, trip, user } = booking;
    // Never below 0.
    const remainingMs = Math.max(0, expiresAt - now());
    // After the first start of the payment, the last minute is for the
    // confirmation (BR-09).
    const closedMs = booking.paymentStartedAt
      ? PAYMENT_CLOSE_MINUTES * MINUTE_MS
      : 0;
    const {
      train,
      from,
      to,
      departureAt,
      arrivalAt,
      isStanding,
      seats,
      upgradePaisa,
    } = describeBooking(booking);

    return {
      id,
      // The job may come up to one minute later. The user sees the truth now.
      status: isHold(status) && remainingMs === 0 ? 'EXPIRED' : status,
      expiresAt,
      // WHY not only expiresAt: the clock of the user may be wrong.
      remainingMs: isHold(status) ? remainingMs : 0,
      // How long the user can still start to pay.
      payRemainingMs: isHold(status) ? Math.max(0, remainingMs - closedMs) : 0,
      // The newest try, or null.
      payment: booking.payments.at(-1)?.status ?? null,
      paymentProvider: booking.payments.at(-1)?.provider ?? null,
      refunds: booking.payments.flatMap(({ refund }) => refund ?? []),
      // cancelReason: why the railway has cancelled the trip, or null (R22.11).
      trip: { id: trip.id, train, cancelReason: trip.cancelReason },
      class: classCode,
      isExtra: booking.isExtra,
      isStanding,
      // The user must know it before the payment (BR-40).
      isRefundable: isRefundable(booking),
      from: from.code,
      to: to.code,
      departureAt,
      arrivalAt,
      seats,
      upgradePaisa,
      totalPaisa: seats.reduce(
        (sum, { farePaisa }) => sum + farePaisa,
        upgradePaisa,
      ),
      // Can this passenger ask for a seat now? The page says if one is free (R8.5).
      canUpgrade:
        isStanding &&
        status === 'CONFIRMED' &&
        isOnTrain(booking, getTrainPosition(trip, now())),
      // Only after the payment.
      pnr,
      passenger: describePassenger(user),
      // If the user can rate this journey, or has done it (BR-27).
      feedback: {
        phase: getFeedbackPhase(booking, now()),
        stars: booking.feedback?.stars ?? null,
      },
      // If the user can cancel this ticket now, and what goes back (R22).
      cancellation:
        status === 'CONFIRMED'
          ? {
              ...getCancellation(booking, now()),
              // The times of the rules count until this moment.
              trainFrom: trip.train.stops[0].station.code,
              trainDepartureAt: trip.departureAt,
            }
          : null,
    };
  }

  /**
   * The steps of one hold in one transaction: an error in any step takes back all
   * steps before it. The locks always come in the same order: user, trip, coaches,
   * ticket count, quota.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {number} userId
   * @param {import('./seatSale.service').Plan} plan
   * @returns {Promise<number>} the id of the booking
   */
  async function saveHold(tx, userId, plan) {
    const { tripId } = plan;
    const createdAt = now();
    const purchaseDate = toServiceDate(createdAt);

    const nid = await bookingRepository.lockUser(tx, userId);
    const isHoldingElsewhere = await bookingRepository.hasHoldOnOtherTrip(tx, {
      userId,
      tripId,
      now: createdAt,
    });
    if (isHoldingElsewhere) {
      throw new ConflictError(
        'HOLD_ON_OTHER_TRAIN',
        'You are holding seats on another train. Please pay for them or release them first.',
      );
    }

    const waitUntil = getWaitUntil(
      await bookingRepository.findOldBookings(tx, { userId, tripId }),
    );
    if (waitUntil && waitUntil > createdAt) {
      const minutes = Math.ceil((waitUntil - createdAt) / MINUTE_MS);
      throw new ConflictError(
        'MUST_WAIT',
        `You did not pay for your last seats on this train. You can hold seats here again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      );
    }

    const seats = await seatSale.takeSeats(tx, plan, { nid, purchaseDate });

    return seatSale.insertBooking(tx, plan, seats, {
      userId,
      status: 'HELD',
      purchaseDate,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + HOLD_MINUTES * MINUTE_MS),
    });
  }

  /**
   * Keeps seats, or one standing place, for a user for 8 minutes (R3.2, BR-09).
   *
   * @param {number} userId
   * @param {import('./seatSale.service').TicketChoice} input
   * @throws {NotFoundError | ValidationError | ConflictError}
   */
  async function hold(userId, input) {
    const plan = await seatSale.planSale(input, 'ONLINE');
    const { tripId } = plan;

    const id = await seatSale.withSeatLock(plan, async () => {
      // The job runs only once a minute. Holds that are over must not stop this
      // user now (BR-37).
      await bookingLifecycle.expireOverdue({ tripId, userId });
      return prisma.$transaction(
        (tx) => saveHold(tx, userId, plan),
        TRANSACTION_OPTIONS,
      );
    });

    const booking = await get(userId, id);
    events.emit('seats.changed', { tripId });
    events.emit('hold.saved', { tripId, expiresAt: booking.expiresAt });
    return booking;
  }

  /**
   * @param {number} userId
   * @param {number} id
   * @throws {NotFoundError} when the user has no such booking
   */
  async function find(userId, id) {
    const booking = await bookingRepository.findBooking(prisma, userId, id);
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }

    return booking;
  }

  /** The same, as the user sees it. */
  async function get(userId, id) {
    return toBookingInfo(await find(userId, id));
  }

  /**
   * Some past journeys and refunds, the newest first (R21.3).
   *
   * @param {number} userId
   * @param {number} [afterId] the last booking that the user already sees
   * @returns {Promise<{ past: object[], hasMorePast: boolean }>}
   * @throws {NotFoundError} when the user has no such booking
   */
  async function listPast(userId, afterId) {
    const after = afterId && (await find(userId, afterId));
    // One more than we show: so we know if there are others.
    const bookings = await bookingRepository.findPastBookings(prisma, userId, {
      now: now(),
      limit: PAST_BOOKINGS_PER_PAGE + 1,
      after,
    });

    return {
      past: bookings.slice(0, PAST_BOOKINGS_PER_PAGE).map(toBookingInfo),
      hasMorePast: bookings.length > PAST_BOOKINGS_PER_PAGE,
    };
  }

  /**
   * The bookings with a ticket or with money, and how many tickets the user can
   * still buy today. Unpaid holds that are over are not here, but they stay in the
   * database: the waiting time (BR-32) and late payments (BR-15) need them.
   *
   * @param {number} userId
   */
  async function list(userId) {
    await bookingLifecycle.expireOverdue({ userId });
    const open = await bookingRepository.findOpenBookings(prisma, userId);
    const upcoming = await bookingRepository.findUpcomingBookings(
      prisma,
      userId,
      now(),
    );
    const ticketCount = await ticketCounterRepository.countUserTickets(prisma, {
      userId,
      purchaseDate: toServiceDate(now()),
    });

    return {
      open: open.map(toBookingInfo),
      upcoming: upcoming.map(toBookingInfo),
      ...(await listPast(userId)),
      ticketsLeftToday: MAX_TICKETS_PER_DAY - ticketCount,
    };
  }

  async function release(userId, id) {
    await bookingLifecycle.release(userId, id);
    return get(userId, id);
  }

  return { get, hold, list, listPast, release };
}

module.exports = { createBookingService };
