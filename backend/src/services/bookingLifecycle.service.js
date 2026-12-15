const { PAYMENT_MINUTES } = require('../config/business');
const {
  assertCanMove,
  isHold,
  keepsSeats,
} = require('../domain/bookingStateMachine');
const { ConflictError, NotFoundError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');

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
    const { tripId, classCode, fromStopIndex, purchaseDate, user } = booking;
    const seatCount = booking._count.seats;

    // The same order as in the hold: ticket count, quota, seats. So a hold and a
    // release can never wait for each other.
    await ticketCounterRepository.removeTickets(
      tx,
      { nid: user.nid, purchaseDate },
      seatCount,
    );
    if (booking.usesQuota) {
      await ticketCounterRepository.returnQuota(
        tx,
        { tripId, classCode, boardingStopIndex: fromStopIndex },
        seatCount,
      );
    }
    await bookingRepository.deleteReservations(tx, booking.id);
  }

  /**
   * Changes the status, and everything that belongs to it.
   *
   * @param {import('@prisma/client').Prisma.TransactionClient} tx
   * @param {LockedBooking} booking locked in the same transaction
   * @param {import('@prisma/client').BookingStatus} status
   * @param {{ expiresAt?: Date, paymentStartedAt?: Date }} [changes]
   */
  async function transition(tx, booking, status, changes = {}) {
    assertCanMove(booking.status, status);
    if (!keepsSeats(booking.status)) {
      // BR-15: a late payment must take the seats again. Until that is built, a
      // booking without seats must never become a paid one.
      throw new Error('Taking the seats again comes with the payment (P5)');
    }

    if (!keepsSeats(status)) {
      await giveBack(tx, booking);
    }
    await bookingRepository.updateBooking(tx, booking.id, {
      status,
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
   * The user goes on to the payment, and gets the payment time (BR-09). A second
   * click changes nothing.
   *
   * @param {number} userId
   * @param {number} id
   */
  async function startPayment(userId, id) {
    const hold = await withOwnHold(userId, id, async (tx, booking) => {
      if (booking.status === 'PENDING_PAYMENT') {
        return booking;
      }
      const startedAt = now();
      const paymentTime = {
        paymentStartedAt: startedAt,
        expiresAt: new Date(startedAt.getTime() + PAYMENT_MINUTES * MINUTE_MS),
      };
      // WHY only the first time: with a failed payment every 10 minutes, someone
      // could keep a seat forever.
      const changes = booking.paymentStartedAt ? {} : paymentTime;
      await transition(tx, booking, 'PENDING_PAYMENT', changes);
      return { ...booking, ...changes };
    });

    events.emit('hold.saved', hold);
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
        console.error(`Booking ${id} could not be ended:`, error);
      }
    }

    return count;
  }

  return { expireOverdue, release, startPayment, transition };
}

module.exports = { createBookingLifecycle };
