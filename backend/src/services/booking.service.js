const {
  HOLD_MINUTES,
  MAX_TICKETS_PER_DAY,
  PAYMENT_CLOSE_MINUTES,
} = require('../config/business');
const { isHold } = require('../domain/bookingStateMachine');
const { calculateFare } = require('../domain/fare');
const { getWaitUntil } = require('../domain/holdWait');
const {
  describeJourney,
  findJourney,
  getSegments,
} = require('../domain/journey');
const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { formatSeatLabel } = require('../domain/seatLayouts');
const { toServiceDate } = require('../domain/serviceDate');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const tripRepository = require('../repositories/trip.repository');

const MINUTE_MS = 60_000;

/** How many of the newest bookings a user sees. The full history comes in P6. */
const NEWEST_BOOKINGS = 20;

// WHY longer than Prisma's 2 and 5 seconds: when a sale opens, many people want
// the same coach, and each one waits for the one before.
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 10_000 };

const NOT_ON_SALE = {
  NOT_OPEN: 'Tickets for this train are not on sale yet.',
  CLOSED: 'Online sales for this train have ended.',
};

/**
 * @typedef {object} HoldInput checked by holdSchema
 * @property {number} tripId
 * @property {string} from station code
 * @property {string} to
 * @property {string} class
 * @property {{ coachId: number, seatNumber: number }[]} seats
 */

/**
 * Creates the service for the bookings of a user (R3, R4, R7, R8).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/seatLock').createSeatLock>} needs.seatLock
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createBookingService({
  prisma,
  seatLock,
  bookingLifecycle,
  events,
  now,
}) {
  /** The booking as the user sees it. */
  function toBookingInfo(booking) {
    const { id, status, classCode, expiresAt, trip } = booking;
    const { fromStopIndex, toStopIndex } = booking;
    // Never below 0.
    const remainingMs = Math.max(0, expiresAt - now());
    // After the first start of the payment, the last minute is for the
    // confirmation (BR-09).
    const closedMs = booking.paymentStartedAt
      ? PAYMENT_CLOSE_MINUTES * MINUTE_MS
      : 0;
    const { stops, ...train } = trip.train;
    const { departureAt, arrivalAt } = describeJourney(
      { serviceDate: trip.serviceDate, stops },
      fromStopIndex,
      toStopIndex,
    );
    const seats = booking.seats.map((seat) => ({
      label: formatSeatLabel(seat.coach.code, classCode, seat.seatNumber),
      coachId: seat.coachId,
      seatNumber: seat.seatNumber,
      farePaisa: seat.basePaisa + seat.serviceChargePaisa,
      serviceChargePaisa: seat.serviceChargePaisa,
    }));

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
      trip: { id: trip.id, train },
      class: classCode,
      from: stops[fromStopIndex].station.code,
      to: stops[toStopIndex].station.code,
      departureAt,
      arrivalAt,
      seats,
      totalPaisa: seats.reduce((sum, { farePaisa }) => sum + farePaisa, 0),
    };
  }

  /**
   * @returns {boolean} true when the seats come from the quota of the boarding station
   * @throws {ConflictError} when this journey is not on sale now (R7)
   */
  function checkSale(trip, { departureAt, stopKms, toIndex }) {
    const phase = getSalesPhase(
      { departureAt: trip.departureAt, boardingAt: departureAt },
      now(),
    );
    if (NOT_ON_SALE[phase]) {
      throw new ConflictError(`SALE_${phase}`, NOT_ON_SALE[phase]);
    }
    const usesQuota = phase === 'QUOTA';
    if (usesQuota && toIndex !== stopKms.length - 1) {
      throw new ConflictError(
        'ONLY_TO_LAST_STATION',
        'Until 48 hours before departure, only tickets to the last station are sold.',
      );
    }

    return usesQuota;
  }

  /**
   * Reads the trip, and checks everything that other users cannot change. WHY
   * before the transaction: locks should be as short as possible.
   *
   * @param {HoldInput} input
   */
  async function planHold({ tripId, from, to, class: classCode, seats }) {
    const trip = await tripRepository.findTripWithCoaches(
      prisma,
      tripId,
      classCode,
    );
    if (!trip) {
      throw new NotFoundError('There is no such trip.');
    }
    const journey = findJourney(
      { serviceDate: trip.serviceDate, stops: trip.train.stops },
      from,
      to,
    );
    if (!journey) {
      throw new ValidationError({ to: 'is not on the way of this train' });
    }
    const coaches = new Map(trip.coaches.map((coach) => [coach.id, coach]));
    const exists = ({ coachId, seatNumber }) =>
      coaches.has(coachId) && seatNumber <= coaches.get(coachId).seatCount;
    if (!seats.every(exists)) {
      throw new ValidationError({ seats: 'has a seat that does not exist' });
    }

    const { stopKms, fromIndex, toIndex } = journey;
    const seatCount = trip.coaches.reduce((sum, c) => sum + c.seatCount, 0);
    return {
      tripId,
      classCode,
      seats,
      coaches,
      fromIndex,
      toIndex,
      segments: getSegments(journey),
      usesQuota: checkSale(trip, journey),
      quota: calculateQuotas(stopKms, seatCount)[fromIndex],
      fare: calculateFare({
        km: stopKms[toIndex] - stopKms[fromIndex],
        routeKm: stopKms.at(-1),
        classCode,
      }),
    };
  }

  /** @typedef {Awaited<ReturnType<typeof planHold>>} Plan */

  /** @param {Plan} plan */
  async function checkSeatsAreFree(
    tx,
    { seats, segments, coaches, classCode },
  ) {
    const [taken] = await bookingRepository.findTakenSeats(tx, seats, segments);

    if (taken) {
      const { code } = coaches.get(taken.coachId);
      const label = formatSeatLabel(code, classCode, taken.seatNumber);
      throw new ConflictError(
        'SEAT_TAKEN',
        `Seat ${label} is not free any more. Please choose another seat.`,
      );
    }
  }

  /** @param {Plan} plan */
  async function takeStationSeats(tx, plan) {
    const { tripId, classCode, fromIndex, quota, seats } = plan;
    const isTaken = await ticketCounterRepository.takeQuota(
      tx,
      { tripId, classCode, boardingStopIndex: fromIndex },
      quota,
      seats.length,
    );

    if (!isTaken) {
      throw new ConflictError(
        'QUOTA_FULL',
        'Your station does not have enough seats left. From 48 hours before departure, all free seats are sold together.',
      );
    }
  }

  /**
   * The steps of one hold in one transaction: an error in any step takes back all
   * steps before it. The locks always come in the same order: user, coaches,
   * ticket count, quota.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {number} userId
   * @param {Plan} plan
   * @returns {Promise<number>} the id of the booking
   */
  async function saveHold(tx, userId, plan) {
    const { tripId, classCode, seats, segments, usesQuota, fare } = plan;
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

    await bookingRepository.lockCoaches(
      tx,
      seats.map(({ coachId }) => coachId),
    );
    await checkSeatsAreFree(tx, plan);

    const isWithinLimit = await ticketCounterRepository.addTickets(
      tx,
      { nid, purchaseDate },
      seats.length,
    );
    if (!isWithinLimit) {
      throw new ConflictError(
        'DAILY_LIMIT',
        `You can buy at most ${MAX_TICKETS_PER_DAY} tickets per day, for all trains together.`,
      );
    }
    if (usesQuota) {
      await takeStationSeats(tx, plan);
    }

    return bookingRepository.insertBooking(
      tx,
      {
        userId,
        tripId,
        classCode,
        fromStopIndex: plan.fromIndex,
        toStopIndex: plan.toIndex,
        status: 'HELD',
        purchaseDate,
        usesQuota,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + HOLD_MINUTES * MINUTE_MS),
      },
      seats.map(({ coachId, seatNumber }) => ({
        coachId,
        seatNumber,
        basePaisa: fare.basePaisa,
        serviceChargePaisa: fare.serviceChargePaisa,
      })),
      segments,
    );
  }

  /**
   * Keeps seats for a user for 8 minutes (R3.2, BR-09).
   *
   * @param {number} userId
   * @param {HoldInput} input
   * @throws {NotFoundError | ValidationError | ConflictError}
   */
  async function hold(userId, input) {
    const plan = await planHold(input);
    const { tripId, seats, segments } = plan;

    // The same things that the database protects: one seat on one part of the route.
    const lockKeys = seats.flatMap(({ coachId, seatNumber }) =>
      segments.map((segment) => `seat:${coachId}:${seatNumber}:${segment}`),
    );
    const id = await seatLock.withLock(lockKeys, async () => {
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
  async function get(userId, id) {
    const booking = await bookingRepository.findBooking(prisma, userId, id);
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }

    return toBookingInfo(booking);
  }

  /**
   * The newest bookings, and how many tickets the user can still buy today.
   *
   * @param {number} userId
   */
  async function list(userId) {
    await bookingLifecycle.expireOverdue({ userId });
    const bookings = await bookingRepository.findNewestBookings(
      prisma,
      userId,
      NEWEST_BOOKINGS,
    );
    const ticketCount = await ticketCounterRepository.countTickets(prisma, {
      userId,
      purchaseDate: toServiceDate(now()),
    });

    return {
      bookings: bookings.map(toBookingInfo),
      ticketsLeftToday: MAX_TICKETS_PER_DAY - ticketCount,
    };
  }

  async function release(userId, id) {
    await bookingLifecycle.release(userId, id);
    return get(userId, id);
  }

  return { get, hold, list, release };
}

module.exports = { createBookingService };
