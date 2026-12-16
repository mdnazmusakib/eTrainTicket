const { FEEDBACK_EMAIL_MINUTES } = require('../config/business');
const {
  assertCanMove,
  isHold,
  keepsSeats,
} = require('../domain/bookingStateMachine');
const { describeJourney, getSegments } = require('../domain/journey');
const { getPassenger } = require('../domain/bookingDetails');
const {
  ConflictError,
  NotFoundError,
  SeatsGoneError,
} = require('../lib/errors');
const { createPnr } = require('../lib/pnr');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const standingRepository = require('../repositories/standing.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const { logger } = require('../lib/logger');

const MINUTE_MS = 60_000;

/** @typedef {Awaited<ReturnType<typeof bookingRepository.lockBooking>>} LockedBooking */

/**
 * Creates the service that changes the status of bookings (R5).
 *
 * WHY one place for all changes: the seats, the daily limit and the quota must
 * always fit to the status. Code that changes only the status would block seats
 * forever, or give them away twice.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createBookingLifecycle({ prisma, events, now }) {
  const isOver = (booking) => booking.expiresAt <= now();

  /** Gives back everything that the booking has taken. */
  async function giveBack(tx, booking) {
    const { tripId, classCode, isExtra, fromStopIndex, purchaseDate } = booking;
    const { nid } = getPassenger(booking);
    const seatCount = booking._count.seats;

    // The same order as in the hold: ticket count, quota or standing place, seats.
    // So a hold and a release can never wait for each other.
    await ticketCounterRepository.removeTickets(
      tx,
      { nid, purchaseDate },
      seatCount,
    );
    if (booking.isStanding) {
      await standingRepository.returnPlace(tx, booking);
      await standingRepository.removePassenger(tx, { tripId, nid });
      return;
    }
    if (booking.usesQuota) {
      await ticketCounterRepository.returnQuota(
        tx,
        { tripId, classCode, isExtra, boardingStopIndex: fromStopIndex },
        seatCount,
      );
    }
    await bookingRepository.deleteReservations(tx, booking.id);
  }

  /**
   * The same place as before. WHY not another coach: the passenger has seen this one
   * before the payment.
   */
  async function takeStandingAgain(tx, { tripId, user }, [{ coachId }], trip) {
    const hasPlace = await standingRepository.takePlace(tx, {
      coachId,
      fromIndex: trip.fromIndex,
      toIndex: trip.toIndex,
    });
    if (!hasPlace) {
      throw new SeatsGoneError('Somebody else has the standing place.');
    }
    const isFirst = await standingRepository.addPassenger(tx, {
      tripId,
      nid: user.nid,
    });
    if (!isFirst) {
      throw new SeatsGoneError('The user has another standing ticket.');
    }
  }

  /**
   * Takes everything that the booking has given back, with the same guards as a
   * hold: the money came after the end (BR-15).
   *
   * @throws {SeatsGoneError} when one guard says no. The transaction must end then.
   */
  async function takeAgain(tx, booking) {
    const { tripId, classCode, isExtra, fromStopIndex, purchaseDate, user } =
      booking;
    const { seats, trip } = await bookingRepository.findSeatsAndTrip(
      tx,
      booking.id,
    );
    const journey = describeJourney(
      { serviceDate: trip.serviceDate, stops: trip.train.stops },
      fromStopIndex,
      booking.toStopIndex,
    );
    if (journey.departureAt <= now()) {
      throw new SeatsGoneError('The train has left.');
    }

    // The same order as in the hold: coaches, ticket count, quota.
    const segments = getSegments(journey);
    const areCoachesThere = await bookingRepository.lockCoaches(
      tx,
      seats.map(({ coachId }) => coachId),
    );
    if (!areCoachesThere) {
      throw new SeatsGoneError('The organizer has removed the coach.');
    }
    if (!booking.isStanding) {
      const taken = await bookingRepository.findTakenSeats(tx, seats, segments);
      if (taken.length > 0) {
        throw new SeatsGoneError('Somebody else has the seats.');
      }
    }
    const isWithinLimit = await ticketCounterRepository.addTickets(
      tx,
      { nid: user.nid, purchaseDate },
      seats.length,
    );
    if (!isWithinLimit) {
      throw new SeatsGoneError('The user has other tickets for this day.');
    }
    if (booking.isStanding) {
      await takeStandingAgain(tx, booking, seats, journey);
      return;
    }
    const isInQuota =
      !booking.usesQuota ||
      (await ticketCounterRepository.takeQuotaAgain(
        tx,
        { tripId, classCode, isExtra, boardingStopIndex: fromStopIndex },
        seats.length,
      ));
    if (!isInQuota) {
      throw new SeatsGoneError('The station has no seats left.');
    }
    await bookingRepository.insertReservations(tx, seats, segments);
  }

  /** When the waiting time of the user starts (BR-32). */
  function getEndedAt(booking, status) {
    if (status === 'CANCELLED') {
      return now();
    }
    // WHY not now: the job may come later than the real end.
    return status === 'EXPIRED' ? booking.expiresAt : null;
  }

  /**
   * The ticket, the email about it, and the email after the journey (R11.2). WHY
   * the emails are only saved here: a slow or broken mail server must never stop
   * a booking (R11.1).
   *
   * @returns {Promise<{ pnr: string }>} what the booking must also save. The same
   *   PNR twice is nearly impossible. Then the database refuses it, and the next
   *   try of the payment gets another one.
   */
  async function giveTicket(tx, { id, arrivalAt, user }) {
    const email = { bookingId: id, toEmail: user.email };
    await emailOutboxRepository.insertEmails(tx, [
      { ...email, type: 'PURCHASE_CONFIRMATION', sendAfter: now() },
      {
        ...email,
        type: 'FEEDBACK_REQUEST',
        sendAfter: new Date(
          arrivalAt.getTime() + FEEDBACK_EMAIL_MINUTES * MINUTE_MS,
        ),
      },
    ]);

    return { pnr: createPnr() };
  }

  /**
   * Changes the status, and everything that belongs to it.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {LockedBooking} booking locked in the same transaction
   * @param {import('@prisma/client').BookingStatus} status
   * @param {{ expiresAt?: Date, paymentStartedAt?: Date }} [changes]
   * @throws {SeatsGoneError} only for EXPIRED -> CONFIRMED
   */
  async function transition(tx, booking, status, changes = {}) {
    assertCanMove(booking.status, status);

    if (!keepsSeats(booking.status)) {
      await takeAgain(tx, booking);
    }
    if (!keepsSeats(status)) {
      await giveBack(tx, booking);
    }
    const ticket = status === 'CONFIRMED' && (await giveTicket(tx, booking));
    await bookingRepository.updateBooking(tx, booking.id, {
      status,
      endedAt: getEndedAt(booking, status),
      ...ticket,
      ...changes,
    });
  }

  /**
   * Locks a hold of this user, and works with it in one transaction.
   *
   * @template T
   * @param {number} userId
   * @param {number} id
   * @param {(tx: import('@prisma/client').Prisma.TransactionClient, booking: LockedBooking) => Promise<T>} work
   * @returns {Promise<T>}
   * @throws {NotFoundError} when the user has no such booking
   * @throws {ConflictError} when it is paid, released, or its time is over
   */
  function withOwnHold(userId, id, work) {
    return prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(tx, id);

      if (booking?.userId !== userId) {
        throw new NotFoundError('There is no such booking.');
      }
      if (!isHold(booking.status) || isOver(booking)) {
        throw new ConflictError(
          'HOLD_OVER',
          'These seats are not held for you any more. Please choose your seats again.',
        );
      }
      return work(tx, booking);
    });
  }

  /**
   * The user gives the seats back (R3.5). Paid tickets are cancelled in another
   * way, with the refund rules (R22).
   *
   * @param {number} userId
   * @param {number} id
   */
  async function release(userId, id) {
    const { tripId } = await withOwnHold(userId, id, async (tx, booking) => {
      await transition(tx, booking, 'CANCELLED');
      return booking;
    });

    events.emit('seats.changed', { tripId });
  }

  /** @returns {Promise<boolean>} false when the booking is not over any more */
  async function expireOne(id) {
    const expired = await prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(tx, id);

      // Asked again after the lock: the user may have started the payment in the
      // last millisecond, or another server was faster.
      if (!isHold(booking.status) || !isOver(booking)) {
        return null;
      }
      await transition(tx, booking, 'EXPIRED');
      return booking;
    });

    if (!expired) {
      return false;
    }
    events.emit('seats.changed', { tripId: expired.tripId });
    return true;
  }

  /**
   * Ends the unpaid bookings whose time is over (R3.4, R10.6).
   *
   * WHY one transaction for each: one problem must not stop the others, and no
   * lock is held for long.
   *
   * @param {{ tripId?: number, userId?: number }} [only] of this trip or of this user; without it, all
   * @returns {Promise<number>} how many were ended
   */
  async function expireOverdue(only) {
    const ids = await bookingRepository.findOverdueIds(prisma, now(), only);
    let count = 0;

    for (const id of ids) {
      try {
        count += (await expireOne(id)) ? 1 : 0;
      } catch (error) {
        logger.error(`Booking ${id} could not be ended:`, error);
      }
    }

    return count;
  }

  return { expireOverdue, release, transition, withOwnHold };
}

module.exports = { createBookingLifecycle };
