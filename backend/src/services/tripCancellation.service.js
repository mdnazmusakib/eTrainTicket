const { describeBooking, getPassenger } = require('../domain/bookingDetails');
const { keepsSeats } = require('../domain/bookingStateMachine');
const { ConflictError, NotFoundError } = require('../lib/errors');
const { tripCancelledSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const paymentRepository = require('../repositories/payment.repository');
const refundRepository = require('../repositories/refund.repository');
const tripRepository = require('../repositories/trip.repository');
const { logger } = require('../lib/logger');

/** The person who clicks waits for these. The job does the rest in the next minute. */
const BOOKINGS_PER_REQUEST = 50;

/**
 * Creates the service that cancels whole trips (R22.11). For the admin
 * and for the organizer.
 *
 * WHY two steps: the trip is marked first, so nobody can buy a ticket any more.
 * Then each booking is cancelled in its own small transaction. One big transaction
 * would lock hundreds of bookings, and one problem would stop all of them (AD-70).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createTripCancellationService({
  prisma,
  bookingLifecycle,
  smsSender,
  events,
  now,
}) {
  /** The trip as the admin and the organizer see it. */
  async function toTripInfo({ train, cancelledAt, ...trip }) {
    const { stops, ...trainInfo } = train;

    return {
      id: trip.id,
      train: trainInfo,
      from: stops[0].station.nameEn,
      to: stops.at(-1).station.nameEn,
      departureAt: trip.departureAt,
      hasLeft: trip.departureAt <= now(),
      cancellation: cancelledAt && {
        at: cancelledAt,
        reason: trip.cancelReason,
        by: trip.cancelledBy?.name ?? null,
      },
      // Who loses something, or who still waits for the cancellation.
      ...(await bookingRepository.countForTrip(prisma, trip.id, now())),
    };
  }

  /**
   * @param {object} where see findTripForAdmin
   * @throws {NotFoundError}
   */
  async function read(where) {
    const trip = await tripRepository.findTripForAdmin(prisma, where);
    if (!trip) {
      throw new NotFoundError('This train does not run on this day.');
    }
    return trip;
  }

  /**
   * @param {{ date: string, trainNumber: number }} search the day on which the train leaves its first station
   */
  async function findTrip({ date, trainNumber }) {
    return toTripInfo(
      await read({
        serviceDate: new Date(`${date}T00:00:00Z`),
        train: { number: trainNumber },
      }),
    );
  }

  async function sendSms(booking, refundPaisa) {
    await smsSender.send({
      userId: booking.user?.id ?? null,
      phone: getPassenger(booking).phone,
      text: tripCancelledSms({
        ...describeBooking(booking),
        refundPaisa,
        reason: booking.trip.cancelReason,
        isCounter: booking.channel === 'COUNTER',
      }),
    });
  }

  /**
   * Cancels one booking. Paid ones get all money back, also the service charge
   * (Sakib, 2026-12-16). The refund of a counter ticket waits until staff pays it
   * in cash.
   *
   * @param {number} id
   */
  async function cancelOne(id) {
    const refundPaisa = await prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(tx, id);

      // Asked again after the lock: another server, or the user, was faster.
      if (!keepsSeats(booking.status)) {
        return null;
      }
      await bookingLifecycle.transition(tx, booking, 'CANCELLED');
      if (booking.status !== 'CONFIRMED') {
        return null;
      }

      const payment = await paymentRepository.findPaid(tx, id);
      await refundRepository.insertRefund(tx, {
        paymentId: payment.id,
        reason: 'CANCELLED_BY_RAILWAY',
        amountPaisa: payment.amountPaisa,
        createdAt: now(),
      });
      // A customer of the counter has no email address.
      if (booking.user) {
        await emailOutboxRepository.insertEmails(tx, [
          {
            bookingId: id,
            type: 'TRIP_CANCELLED',
            toEmail: booking.user.email,
            sendAfter: now(),
          },
        ]);
      }
      return payment.amountPaisa;
    });

    if (refundPaisa !== null) {
      // After the transaction: a problem with the SMS must not stop the refund.
      // The email is saved, so the passenger always hears about it.
      await sendSms(await bookingRepository.findById(prisma, id), refundPaisa);
    }
  }

  /**
   * Cancels what still has seats on a cancelled trip. Safe to run again and again:
   * a booking that is done is not found any more. A job calls it every minute, so a
   * server that stops in the middle forgets nobody.
   *
   * @param {{ tripId?: number, limit?: number }} [only] without it, all
   */
  async function cancelBookings(only) {
    const ids = await bookingRepository.findIdsOnCancelledTrips(prisma, only);

    for (const id of ids) {
      try {
        await cancelOne(id);
      } catch (error) {
        // One problem must not stop the others.
        logger.error(`Booking ${id} of a cancelled trip had a problem:`, error);
      }
    }
  }

  /**
   * Cancels a trip. It is final. The same call again changes nothing: the first
   * reason stays.
   *
   * @param {number} staffId the admin or the organizer who does it
   * @param {number} id
   * @param {string} reason
   * @throws {NotFoundError}
   * @throws {ConflictError} when the train has left its first station
   */
  async function cancelTrip(staffId, id, reason) {
    const isMarked = await tripRepository.markCancelled(prisma, id, {
      cancelledAt: now(),
      cancelReason: reason,
      cancelledById: staffId,
    });
    const trip = await read({ id });
    if (!trip.cancelledAt) {
      throw new ConflictError(
        'TRIP_HAS_LEFT',
        'This train has already left its first station.',
      );
    }

    if (isMarked) {
      // Open seat pages must not wait for the bookings.
      events.emit('seats.changed', { tripId: id });
    }
    await cancelBookings({ tripId: id, limit: BOOKINGS_PER_REQUEST });
    events.emit('seats.changed', { tripId: id });

    return toTripInfo(trip);
  }

  return { cancelBookings, cancelTrip, findTrip };
}

module.exports = { createTripCancellationService };
