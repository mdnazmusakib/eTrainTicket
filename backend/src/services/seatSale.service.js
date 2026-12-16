const { MAX_TICKETS_PER_DAY } = require('../config/business');
const { calculateFare } = require('../domain/fare');
const { findJourney, getSegments } = require('../domain/journey');
const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { formatSeatLabel } = require('../domain/seatLayouts');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const tripRepository = require('../repositories/trip.repository');

// WHY longer than Prisma's 2 and 5 seconds: when a sale opens, many people want
// the same coach, and each one waits for the one before.
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 10_000 };

const NOT_ON_SALE = {
  NOT_OPEN: () => 'Tickets for this train are not on sale yet.',
  CLOSED: (channel) =>
    channel === 'COUNTER'
      ? 'This train has already left this station.'
      : 'Online sales for this train have ended.',
  CANCELLED: () => 'The railway has cancelled this train.',
};

/** Why the limit of 4 says no (BR-08), for the one who reads it. */
const LIMIT_TEXTS = {
  ONLINE: () =>
    `You can buy at most ${MAX_TICKETS_PER_DAY} tickets per day, for all trains together.`,
  COUNTER: (left) =>
    left === 0
      ? `This NID already has ${MAX_TICKETS_PER_DAY} tickets today. Online and counter tickets count together.`
      : `This NID can buy only ${left} more ticket${left === 1 ? '' : 's'} today. Online and counter tickets count together.`,
};

/** @typedef {import('../domain/fare').BookingChannel} BookingChannel */

/**
 * @typedef {object} SeatChoice checked by the validators
 * @property {number} tripId
 * @property {string} from station code
 * @property {string} to
 * @property {string} class
 * @property {{ coachId: number, seatNumber: number }[]} seats
 */

/**
 * Creates the part of a sale that is the same online and at the counter: what can
 * be sold, and taking the seats with all guards (R3, R4, R7, R8).
 *
 * WHY one place: if the counter had its own checks, one of both would be forgotten
 * some day. Then two people have the same seat, or one person has 8 tickets.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/seatLock').createSeatLock>} needs.seatLock
 * @param {() => Date} needs.now
 */
function createSeatSale({ prisma, seatLock, now }) {
  /**
   * @returns {boolean} true when the seats come from the quota of the boarding station
   * @throws {ConflictError} when this journey is not on sale now (R7)
   */
  function checkSale(channel, trip, { departureAt, stopKms, toIndex }) {
    const phase = getSalesPhase(
      {
        departureAt: trip.departureAt,
        boardingAt: departureAt,
        isCancelled: trip.cancelledAt !== null,
      },
      now(),
      channel,
    );
    if (NOT_ON_SALE[phase]) {
      throw new ConflictError(`SALE_${phase}`, NOT_ON_SALE[phase](channel));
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
   * @param {SeatChoice} input
   * @param {BookingChannel} channel
   * @throws {NotFoundError | ValidationError | ConflictError}
   */
  async function planSale(input, channel) {
    const { tripId, from, to, class: classCode, seats } = input;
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

    // The coaches decide, not the user: XTRA coaches have another price.
    const { isExtra } = coaches.get(seats[0].coachId);
    if (seats.some(({ coachId }) => coaches.get(coachId).isExtra !== isExtra)) {
      throw new ValidationError({
        seats: 'must all be in normal coaches, or all in XTRA coaches',
      });
    }

    const { arrivalAt, stopKms, fromIndex, toIndex } = journey;
    const seatCount = trip.coaches
      .filter((coach) => coach.isExtra === isExtra)
      .reduce((sum, coach) => sum + coach.seatCount, 0);
    return {
      channel,
      tripId,
      classCode,
      isExtra,
      seats,
      coaches,
      fromIndex,
      toIndex,
      arrivalAt,
      segments: getSegments(journey),
      usesQuota: checkSale(channel, trip, journey),
      quota: calculateQuotas(stopKms, seatCount)[fromIndex],
      fare: calculateFare({
        km: stopKms[toIndex] - stopKms[fromIndex],
        routeKm: stopKms.at(-1),
        classCode,
        isExtra,
        isHoliday: trip.specialOccasion,
        channel,
      }),
    };
  }

  /** @typedef {Awaited<ReturnType<typeof planSale>>} Plan */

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
    const { tripId, classCode, isExtra, fromIndex, quota, seats } = plan;
    const isTaken = await ticketCounterRepository.takeQuota(
      tx,
      { tripId, classCode, isExtra, boardingStopIndex: fromIndex },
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
   * Takes the seats in the transaction of the booking, with all guards. The locks
   * always come in the same order: trip, coaches, ticket count, quota.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {Plan} plan
   * @param {{ nid: string, purchaseDate: Date }} buyer
   * @throws {ConflictError} when one guard says no. Then nothing is saved.
   */
  async function takeSeats(tx, plan, buyer) {
    const { channel, tripId, seats, usesQuota } = plan;

    // Asked again: the admin may have cancelled the trip since planSale.
    const { isCancelled, isRemoved } = await tripRepository.lockTrip(
      tx,
      tripId,
    );
    if (isCancelled) {
      throw new ConflictError('SALE_CANCELLED', NOT_ON_SALE.CANCELLED());
    }
    if (isRemoved) {
      throw new ConflictError(
        'TRIP_REMOVED',
        'This train does not run on this day any more. Please choose another train.',
      );
    }
    const areCoachesThere = await bookingRepository.lockCoaches(
      tx,
      seats.map(({ coachId }) => coachId),
    );
    if (!areCoachesThere) {
      throw new ConflictError(
        'COACH_REMOVED',
        'This coach is not on the train any more. Please choose another seat.',
      );
    }
    await checkSeatsAreFree(tx, plan);

    const isWithinLimit = await ticketCounterRepository.addTickets(
      tx,
      buyer,
      seats.length,
    );
    if (!isWithinLimit) {
      const count = await ticketCounterRepository.countTickets(tx, buyer);
      throw new ConflictError(
        'DAILY_LIMIT',
        LIMIT_TEXTS[channel](MAX_TICKETS_PER_DAY - count),
      );
    }
    if (usesQuota) {
      await takeStationSeats(tx, plan);
    }
  }

  /**
   * Saves the booking with its seats. Call takeSeats first, in the same transaction.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {Plan} plan
   * @param {object} booking what is different online and at the counter
   * @returns {Promise<number>} the id of the booking
   */
  function insertBooking(tx, plan, booking) {
    const { seats, segments, fare } = plan;

    return bookingRepository.insertBooking(
      tx,
      {
        channel: plan.channel,
        tripId: plan.tripId,
        classCode: plan.classCode,
        isExtra: plan.isExtra,
        fromStopIndex: plan.fromIndex,
        toStopIndex: plan.toIndex,
        arrivalAt: plan.arrivalAt,
        usesQuota: plan.usesQuota,
        ...booking,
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
   * Lets only one sale at a time work with these seats, before the database does
   * it (BR-31).
   *
   * @template T
   * @param {Plan} plan
   * @param {() => Promise<T>} work
   * @returns {Promise<T>}
   */
  function withSeatLock({ seats, segments }, work) {
    // The same things that the database protects: one seat on one part of the route.
    const lockKeys = seats.flatMap(({ coachId, seatNumber }) =>
      segments.map((segment) => `seat:${coachId}:${seatNumber}:${segment}`),
    );

    return seatLock.withLock(lockKeys, work);
  }

  return { insertBooking, planSale, takeSeats, withSeatLock };
}

module.exports = { TRANSACTION_OPTIONS, createSeatSale };
