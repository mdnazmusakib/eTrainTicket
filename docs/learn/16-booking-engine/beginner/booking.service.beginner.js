// Task 16, 2026-12-15. Study snapshot: not maintained, not imported by the app.
// All 46 tests of booking.test.js pass, but in bookingRaces.test.js it sells one seat to 10 users.
// BEGINNER VERSION, only for learning. Production: backend/src/services/booking.service.js
// "First check, then save", without a transaction, a lock or SeatReservation rows.
// One user after the other: correct. Two users at the same moment: both get the seat.

const { calculateFare } = require('../domain/fare');
const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { toMoment, toServiceDate } = require('../domain/serviceDate');
const { formatSeatLabel } = require('../domain/seatLayouts');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');

const EVERYTHING = {
  seats: { include: { coach: true } },
  trip: {
    include: {
      train: {
        include: {
          stops: { orderBy: { stopIndex: 'asc' }, include: { station: true } },
        },
      },
    },
  },
};

function createBookingService({ prisma, now }) {
  // A booking counts when it is paid, or when its time is not over.
  const isActive = () => ({
    OR: [
      { status: 'CONFIRMED' },
      {
        status: { in: ['HELD', 'PENDING_PAYMENT'] },
        expiresAt: { gt: now() },
      },
    ],
  });

  function show(booking) {
    const { train, serviceDate, id } = booking.trip;
    const from = train.stops[booking.fromStopIndex];
    const to = train.stops[booking.toStopIndex];
    const seats = booking.seats.map((seat) => ({
      label: formatSeatLabel(
        seat.coach.code,
        booking.classCode,
        seat.seatNumber,
      ),
      coachId: seat.coachId,
      seatNumber: seat.seatNumber,
      farePaisa: seat.basePaisa + seat.serviceChargePaisa,
    }));
    const isOver =
      ['HELD', 'PENDING_PAYMENT'].includes(booking.status) &&
      booking.expiresAt <= now();

    return {
      id: booking.id,
      status: isOver ? 'EXPIRED' : booking.status,
      expiresAt: booking.expiresAt,
      trip: {
        id,
        train: {
          number: train.number,
          nameEn: train.nameEn,
          nameBn: train.nameBn,
        },
      },
      class: booking.classCode,
      from: from.station.code,
      to: to.station.code,
      departureAt: toMoment(serviceDate, from.departMin, from.departDayOffset),
      arrivalAt: toMoment(serviceDate, to.arriveMin, to.arriveDayOffset),
      seats,
      totalPaisa: seats.reduce((sum, seat) => sum + seat.farePaisa, 0),
    };
  }

  async function find(userId, id) {
    const booking = await prisma.booking.findFirst({
      where: { id, userId },
      include: EVERYTHING,
    });
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }
    return booking;
  }

  function countTicketsToday(userId) {
    return prisma.bookingSeat.count({
      where: {
        booking: { userId, purchaseDate: toServiceDate(now()), ...isActive() },
      },
    });
  }

  async function hold(userId, input) {
    const { tripId, from, to, class: classCode, seats } = input;

    // 1. Load the trip and find the journey.
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      include: { coaches: { where: { classCode } }, ...EVERYTHING.trip.include },
    });
    if (!trip) {
      throw new NotFoundError('There is no such trip.');
    }
    const { stops } = trip.train;
    const fromIndex = stops.findIndex((stop) => stop.station.code === from);
    const toIndex = stops.findIndex((stop) => stop.station.code === to);
    if (fromIndex === -1 || fromIndex >= toIndex) {
      throw new ValidationError({ to: 'is not on the way of this train' });
    }

    // 2. Check the seats.
    for (const { coachId, seatNumber } of seats) {
      const coach = trip.coaches.find((item) => item.id === coachId);
      if (!coach || seatNumber > coach.seatCount) {
        throw new ValidationError({ seats: 'has a seat that does not exist' });
      }
    }

    // 3. Can this journey be bought now?
    const phase = getSalesPhase(
      {
        departureAt: trip.departureAt,
        boardingAt: toMoment(
          trip.serviceDate,
          stops[fromIndex].departMin,
          stops[fromIndex].departDayOffset,
        ),
      },
      now(),
    );
    if (phase === 'NOT_OPEN' || phase === 'CLOSED') {
      throw new ConflictError(`SALE_${phase}`, 'The sale is not open.');
    }
    if (phase === 'QUOTA' && toIndex !== stops.length - 1) {
      throw new ConflictError('ONLY_TO_LAST_STATION', 'Not on sale yet.');
    }

    // 4. Is there a hold on another train?
    const otherHold = await prisma.booking.findFirst({
      where: {
        userId,
        tripId: { not: tripId },
        status: { in: ['HELD', 'PENDING_PAYMENT'] },
        expiresAt: { gt: now() },
      },
    });
    if (otherHold) {
      throw new ConflictError('HOLD_ON_OTHER_TRAIN', 'Finish that one first.');
    }

    // 5. Are the seats free?
    const taken = await prisma.bookingSeat.findFirst({
      where: {
        OR: seats,
        booking: {
          fromStopIndex: { lt: toIndex },
          toStopIndex: { gt: fromIndex },
          ...isActive(),
        },
      },
    });
    if (taken) {
      throw new ConflictError('SEAT_TAKEN', 'This seat is taken.');
    }

    // 6. The limit of 4 per day.
    if ((await countTicketsToday(userId)) + seats.length > 4) {
      throw new ConflictError('DAILY_LIMIT', 'At most 4 tickets per day.');
    }

    // 7. The seats of this station.
    const stopKms = stops.map((stop) => stop.km);
    if (phase === 'QUOTA') {
      const seatCount = trip.coaches.reduce((sum, c) => sum + c.seatCount, 0);
      const total = calculateQuotas(stopKms, seatCount)[fromIndex];
      const used = await prisma.bookingSeat.count({
        where: {
          booking: {
            tripId,
            classCode,
            fromStopIndex: fromIndex,
            usesQuota: true,
            ...isActive(),
          },
        },
      });
      if (used + seats.length > total) {
        throw new ConflictError('QUOTA_FULL', 'No seats left here.');
      }
    }

    // 8. Everything is fine, so save it. Between the checks and this line,
    // another user can do exactly the same.
    const fare = calculateFare({
      km: stopKms[toIndex] - stopKms[fromIndex],
      routeKm: stopKms.at(-1),
      classCode,
    });
    const booking = await prisma.booking.create({
      data: {
        userId,
        tripId,
        classCode,
        fromStopIndex: fromIndex,
        toStopIndex: toIndex,
        status: 'HELD',
        purchaseDate: toServiceDate(now()),
        usesQuota: phase === 'QUOTA',
        createdAt: now(),
        expiresAt: new Date(now().getTime() + 8 * 60_000),
        seats: {
          create: seats.map(({ coachId, seatNumber }) => ({
            coachId,
            seatNumber,
            basePaisa: fare.basePaisa,
            serviceChargePaisa: fare.serviceChargePaisa,
          })),
        },
      },
      include: EVERYTHING,
    });
    return show(booking);
  }

  async function list(userId) {
    const bookings = await prisma.booking.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
      take: 20,
      include: EVERYTHING,
    });
    return {
      bookings: bookings.map(show),
      ticketsLeftToday: 4 - (await countTicketsToday(userId)),
    };
  }

  const get = async (userId, id) => show(await find(userId, id));

  async function startPayment(userId, id) {
    const booking = await find(userId, id);
    const { status } = show(booking);
    if (status === 'PENDING_PAYMENT') {
      return show(booking);
    }
    if (status !== 'HELD') {
      throw new ConflictError('HOLD_OVER', 'The time is over.');
    }
    const firstTime = {
      paymentStartedAt: now(),
      expiresAt: new Date(now().getTime() + 10 * 60_000),
    };
    await prisma.booking.update({
      where: { id },
      data: {
        status: 'PENDING_PAYMENT',
        ...(booking.paymentStartedAt ? {} : firstTime),
      },
    });
    return get(userId, id);
  }

  async function release(userId, id) {
    const { status } = show(await find(userId, id));
    if (!['HELD', 'PENDING_PAYMENT'].includes(status)) {
      throw new ConflictError('HOLD_OVER', 'These seats are not held.');
    }
    await prisma.booking.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    return get(userId, id);
  }

  return { get, hold, list, release, startPayment };
}

module.exports = { createBookingService };
