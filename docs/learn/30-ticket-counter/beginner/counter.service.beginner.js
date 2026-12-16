// Task 30: ticket counter (P8 part 3). 2026-12-16.
// Study snapshot, not maintained, not imported by the app.
// It passes all tests with one person at a time. It fails when two people click at
// the same moment, and when a sale stops in the middle. See ../explanation.md.

const {
  describeBooking,
  describePassenger,
  getPassenger,
} = require('../domain/bookingDetails');
const { calculateFare } = require('../domain/fare');
const { findJourney, getSegments } = require('../domain/journey');
const { toPersonKey } = require('../domain/nid');
const { calculateQuotas } = require('../domain/quota');
const { getCancellation, isRefundable } = require('../domain/refundPolicy');
const { getSalesPhase } = require('../domain/salesWindow');
const { addDays, toMoment, toServiceDate } = require('../domain/serviceDate');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');
const { createPnr } = require('../lib/pnr');
const { DETAILS } = require('../repositories/booking.repository');
const tripRepository = require('../repositories/trip.repository');

function createCounterService({ prisma, events, now }) {
  function toInfo(booking) {
    const { id, status, classCode, pnr, trip } = booking;
    const journey = describeBooking(booking);
    const refunds = booking.payments.flatMap(({ refund }) => refund ?? []);

    return {
      id,
      status,
      pnr,
      trip: {
        id: trip.id,
        train: journey.train,
        cancelReason: trip.cancelReason,
      },
      class: classCode,
      isExtra: booking.isExtra,
      isRefundable: isRefundable(booking),
      from: journey.from.code,
      to: journey.to.code,
      departureAt: journey.departureAt,
      arrivalAt: journey.arrivalAt,
      seats: journey.seats,
      totalPaisa: journey.seats.reduce((sum, seat) => sum + seat.farePaisa, 0),
      soldAt: booking.createdAt,
      passenger: describePassenger(getPassenger(booking)),
      cancellation:
        status === 'CONFIRMED' ? getCancellation(booking, now()) : null,
      refund: refunds[0] ?? null,
    };
  }

  async function sell(staffId, choice, customer) {
    const { tripId, from, to, class: classCode, seats } = choice;

    // 1. Can this journey be sold?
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
    const phase = getSalesPhase(
      {
        departureAt: trip.departureAt,
        boardingAt: journey.departureAt,
        isCancelled: trip.cancelledAt !== null,
      },
      now(),
      'COUNTER',
    );
    if (['NOT_OPEN', 'CLOSED', 'CANCELLED'].includes(phase)) {
      throw new ConflictError(`SALE_${phase}`, 'This train is not on sale.');
    }
    if (phase === 'QUOTA' && journey.toIndex !== journey.stopKms.length - 1) {
      throw new ConflictError('ONLY_TO_LAST_STATION', 'Only to the end.');
    }

    // 2. Do the seats exist, and are they free?
    const chosenCoaches = seats.map(({ coachId }) =>
      trip.coaches.find(({ id }) => id === coachId),
    );
    if (
      seats.some(
        ({ seatNumber }, index) =>
          !chosenCoaches[index] || seatNumber > chosenCoaches[index].seatCount,
      )
    ) {
      throw new ValidationError({ seats: 'has a seat that does not exist' });
    }
    const { isExtra } = chosenCoaches[0];
    const segments = getSegments(journey);
    for (const seat of seats) {
      const taken = await prisma.seatReservation.findFirst({
        where: { ...seat, segmentIndex: { in: segments } },
      });
      if (taken) {
        throw new ConflictError('SEAT_TAKEN', 'This seat is not free.');
      }
    }

    // 3. Has this person less than 4 tickets today?
    const purchaseDate = toServiceDate(now());
    const key = { nid: toPersonKey(customer.nid), purchaseDate };
    const day = await prisma.dailyTicketCount.findUnique({
      where: { nid_purchaseDate: key },
    });
    const left = 4 - (day?.count ?? 0);
    if (seats.length > left) {
      throw new ConflictError(
        'DAILY_LIMIT',
        left === 0
          ? 'This NID already has 4 tickets today. Online and counter tickets count together.'
          : `This NID can buy only ${left} more tickets today.`,
      );
    }
    await prisma.dailyTicketCount.upsert({
      where: { nid_purchaseDate: key },
      create: { ...key, count: seats.length },
      update: { count: (day?.count ?? 0) + seats.length },
    });

    // 4. Has the station enough seats?
    if (phase === 'QUOTA') {
      const seatCount = trip.coaches
        .filter((coach) => coach.isExtra === isExtra)
        .reduce((sum, coach) => sum + coach.seatCount, 0);
      const total = calculateQuotas(journey.stopKms, seatCount)[
        journey.fromIndex
      ];
      const quotaKey = {
        tripId,
        classCode,
        isExtra,
        boardingStopIndex: journey.fromIndex,
      };
      const quota = await prisma.quotaAllocation.findUnique({
        where: { tripId_classCode_isExtra_boardingStopIndex: quotaKey },
      });
      const used = (quota?.used ?? 0) + seats.length;
      if (used > total) {
        throw new ConflictError('QUOTA_FULL', 'No seats for this station.');
      }
      await prisma.quotaAllocation.upsert({
        where: { tripId_classCode_isExtra_boardingStopIndex: quotaKey },
        create: { ...quotaKey, total, used },
        update: { used },
      });
    }

    // 5. Save the ticket, the seats and the cash.
    const fare = calculateFare({
      km: journey.stopKms[journey.toIndex] - journey.stopKms[journey.fromIndex],
      routeKm: journey.stopKms.at(-1),
      classCode,
      isExtra,
      isHoliday: trip.specialOccasion,
      channel: 'COUNTER',
    });
    const booking = await prisma.booking.create({
      data: {
        channel: 'COUNTER',
        customerName: customer.name,
        customerPhone: customer.phone,
        customerNid: customer.nid,
        soldById: staffId,
        tripId,
        classCode,
        isExtra,
        fromStopIndex: journey.fromIndex,
        toStopIndex: journey.toIndex,
        status: 'CONFIRMED',
        purchaseDate,
        usesQuota: phase === 'QUOTA',
        createdAt: now(),
        expiresAt: now(),
        arrivalAt: journey.arrivalAt,
        pnr: createPnr(),
      },
    });
    for (const { coachId, seatNumber } of seats) {
      const seat = await prisma.bookingSeat.create({
        data: {
          bookingId: booking.id,
          coachId,
          seatNumber,
          basePaisa: fare.basePaisa,
          serviceChargePaisa: fare.serviceChargePaisa,
        },
      });
      for (const segmentIndex of segments) {
        await prisma.seatReservation.create({
          data: { bookingSeatId: seat.id, coachId, seatNumber, segmentIndex },
        });
      }
    }
    await prisma.payment.create({
      data: {
        bookingId: booking.id,
        idempotencyKey: `cash-${booking.id}`,
        provider: 'CASH',
        tranId: `cash-${booking.id}`,
        valId: `cash-${booking.id}`,
        amountPaisa: fare.totalPaisa * seats.length,
        status: 'PAID',
        createdAt: now(),
        finishedAt: now(),
      },
    });

    events.emit('seats.changed', { tripId });
    return getSale(staffId, booking.id);
  }

  async function getSale(staffId, id) {
    const booking = await prisma.booking.findFirst({
      where: { id, soldById: staffId },
      select: DETAILS,
    });
    if (!booking) {
      throw new NotFoundError('You have not sold such a ticket.');
    }
    return toInfo(booking);
  }

  async function listToday(staffId) {
    const today = toServiceDate(now());
    const bookings = await prisma.booking.findMany({
      where: { soldById: staffId, purchaseDate: today },
      orderBy: { id: 'desc' },
      select: DETAILS,
    });
    const refunds = await prisma.refund.findMany({
      where: {
        paidById: staffId,
        paidAt: { gte: toMoment(today, 0), lt: toMoment(addDays(today, 1), 0) },
      },
      orderBy: { id: 'desc' },
      include: { payment: { include: { booking: true } } },
    });
    const sales = bookings.map(toInfo);
    const soldPaisa = sales.reduce((sum, sale) => sum + sale.totalPaisa, 0);
    const refundedPaisa = refunds.reduce((sum, r) => sum + r.amountPaisa, 0);

    return {
      sales,
      refunds: refunds.map(({ id, amountPaisa, paidAt, payment }) => ({
        id,
        pnr: payment.booking.pnr,
        amountPaisa,
        paidAt,
      })),
      soldPaisa,
      refundedPaisa,
      cashPaisa: soldPaisa - refundedPaisa,
    };
  }

  async function read({ pnr, nid }) {
    const booking = await prisma.booking.findUnique({
      where: { pnr },
      select: DETAILS,
    });
    if (
      !booking ||
      toPersonKey(getPassenger(booking).nid) !== toPersonKey(nid)
    ) {
      throw new NotFoundError('There is no ticket with this PNR and this NID.');
    }
    if (booking.channel === 'ONLINE') {
      throw new ConflictError(
        'ONLINE_TICKET',
        'This ticket was bought online. Only the owner can cancel it, on the website.',
      );
    }
    return booking;
  }

  const find = async (ticket) => toInfo(await read(ticket));

  async function cancel(staffId, { refundPaisa, ...ticket }) {
    const booking = await read(ticket);
    const quote = getCancellation(booking, now());
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictError('NOT_A_TICKET', 'It is already cancelled.');
    }
    if (quote.phase !== 'OPEN') {
      throw new ConflictError(quote.phase, 'It cannot be cancelled.');
    }
    if (quote.refundPaisa !== refundPaisa) {
      throw new ConflictError('REFUND_CHANGED', 'The refund has changed.');
    }

    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'CANCELLED', endedAt: now() },
    });
    await prisma.seatReservation.deleteMany({
      where: { bookingSeat: { bookingId: booking.id } },
    });
    await prisma.dailyTicketCount.update({
      where: {
        nid_purchaseDate: {
          nid: toPersonKey(booking.customerNid),
          purchaseDate: booking.purchaseDate,
        },
      },
      data: { count: { decrement: booking.seats.length } },
    });
    const { usesQuota } = await prisma.booking.findUnique({
      where: { id: booking.id },
    });
    if (usesQuota) {
      await prisma.quotaAllocation.update({
        where: {
          tripId_classCode_isExtra_boardingStopIndex: {
            tripId: booking.trip.id,
            classCode: booking.classCode,
            isExtra: booking.isExtra,
            boardingStopIndex: booking.fromStopIndex,
          },
        },
        data: { used: { decrement: booking.seats.length } },
      });
    }
    const payment = await prisma.payment.findFirst({
      where: { bookingId: booking.id, status: 'PAID' },
    });
    await prisma.refund.create({
      data: {
        paymentId: payment.id,
        reason: 'CANCELLED_BY_USER',
        amountPaisa: quote.refundPaisa,
        deductionPaisa: quote.deductionPaisa,
        status: 'PAID',
        createdAt: now(),
        paidAt: now(),
        paidById: staffId,
      },
    });

    events.emit('seats.changed', { tripId: booking.trip.id });
    return find(ticket);
  }

  async function payWaiting(staffId, ticket) {
    const booking = await read(ticket);
    const refund = await prisma.refund.findFirst({
      where: { payment: { bookingId: booking.id } },
    });
    if (refund?.status !== 'PENDING') {
      throw new ConflictError('NOTHING_TO_PAY', 'There is nothing to pay.');
    }
    await prisma.refund.update({
      where: { id: refund.id },
      data: { status: 'PAID', paidAt: now(), paidById: staffId },
    });

    return find(ticket);
  }

  return { cancel, find, getSale, listToday, payWaiting, sell };
}

module.exports = { createCounterService };
