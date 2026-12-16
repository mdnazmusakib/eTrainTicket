// Study snapshot of backend/src/services/tripCancellation.service.js. Not maintained, not imported by the app.
const { describeBooking } = require('../domain/bookingDetails');
const { NotFoundError, ConflictError } = require('../lib/errors');
const { tripCancelledSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');

// Beginner version: every step is written out, and the database is used directly.
function createTripCancellationService({
  prisma,
  bookingLifecycle,
  smsSender,
  events,
  now,
}) {
  async function showTrip(where) {
    const trip = await prisma.trip.findFirst({
      where,
      include: {
        cancelledBy: true,
        bookings: { include: { seats: true, payments: true } },
        train: {
          include: {
            stops: {
              orderBy: { stopIndex: 'asc' },
              include: { station: true },
            },
          },
        },
      },
    });
    if (!trip) {
      throw new NotFoundError('This train does not run on this day.');
    }

    let paidBookings = 0;
    let paidSeats = 0;
    let paidPaisa = 0;
    let holds = 0;
    for (const booking of trip.bookings) {
      if (booking.status === 'CONFIRMED') {
        paidBookings = paidBookings + 1;
        paidSeats = paidSeats + booking.seats.length;
        for (const payment of booking.payments) {
          if (payment.status === 'PAID') {
            paidPaisa = paidPaisa + payment.amountPaisa;
          }
        }
      }
      if (booking.status === 'HELD' || booking.status === 'PENDING_PAYMENT') {
        holds = holds + 1;
      }
    }

    let cancellation = null;
    if (trip.cancelledAt) {
      cancellation = {
        at: trip.cancelledAt,
        reason: trip.cancelReason,
        by: trip.cancelledBy ? trip.cancelledBy.name : null,
      };
    }

    return {
      id: trip.id,
      train: { number: trip.train.number, nameEn: trip.train.nameEn },
      from: trip.train.stops[0].station.nameEn,
      to: trip.train.stops[trip.train.stops.length - 1].station.nameEn,
      departureAt: trip.departureAt,
      hasLeft: trip.departureAt <= now(),
      cancellation,
      paidBookings,
      paidSeats,
      paidPaisa,
      holds,
    };
  }

  async function findTrip({ date, trainNumber }) {
    return showTrip({
      serviceDate: new Date(`${date}T00:00:00Z`),
      train: { number: trainNumber },
    });
  }

  async function cancelBookings(tripId) {
    const where = {
      status: { in: ['HELD', 'PENDING_PAYMENT', 'CONFIRMED'] },
      trip: { cancelledAt: { not: null } },
    };
    if (tripId) {
      where.tripId = tripId;
    }
    const bookings = await prisma.booking.findMany({ where });

    for (const { id } of bookings) {
      try {
        let paidPayment = null;

        await prisma.$transaction(async (tx) => {
          const booking = await bookingRepository.lockBooking(tx, id);
          if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
            return;
          }
          await bookingLifecycle.transition(tx, booking, 'CANCELLED');

          if (booking.status === 'CONFIRMED') {
            paidPayment = await tx.payment.findFirst({
              where: { bookingId: id, status: 'PAID' },
            });
            await tx.refund.create({
              data: {
                paymentId: paidPayment.id,
                reason: 'CANCELLED_BY_RAILWAY',
                amountPaisa: paidPayment.amountPaisa,
                createdAt: now(),
              },
            });
            await tx.emailOutbox.create({
              data: {
                bookingId: id,
                type: 'TRIP_CANCELLED',
                toEmail: booking.user.email,
                sendAfter: now(),
              },
            });
          }
        });

        if (paidPayment) {
          const booking = await bookingRepository.findById(prisma, id);
          await smsSender.send({
            userId: booking.user.id,
            phone: booking.user.phone,
            text: tripCancelledSms({
              ...describeBooking(booking),
              refundPaisa: paidPayment.amountPaisa,
              reason: booking.trip.cancelReason,
            }),
          });
        }
      } catch (error) {
        console.error(error);
      }
    }
  }

  async function cancelTrip(adminId, id, reason) {
    const trip = await prisma.trip.findUnique({ where: { id } });
    if (!trip) {
      throw new NotFoundError('This train does not run on this day.');
    }
    if (trip.cancelledAt === null) {
      if (trip.departureAt <= now()) {
        throw new ConflictError(
          'TRIP_HAS_LEFT',
          'This train has already left its first station.',
        );
      }
      await prisma.trip.update({
        where: { id },
        data: {
          cancelledAt: now(),
          cancelReason: reason,
          cancelledById: adminId,
        },
      });
    }
    await cancelBookings(id);
    events.emit('seats.changed', { tripId: id });
    return showTrip({ id });
  }

  return { findTrip, cancelBookings, cancelTrip };
}

module.exports = { createTripCancellationService };
