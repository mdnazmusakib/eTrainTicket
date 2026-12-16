const { randomUUID } = require('node:crypto');

const { UPGRADE } = require('../config/business');
const {
  describeBooking,
  describePassenger,
  formatPlaceLabel,
  getPassenger,
} = require('../domain/bookingDetails');
const { isHold } = require('../domain/bookingStateMachine');
const { formatSeatLabel } = require('../domain/seatLayouts');
const { addDays, toMoment, toServiceDate } = require('../domain/serviceDate');
const {
  getNextStop,
  getPlannedTime,
  getTimetablePosition,
  isOnTrain,
} = require('../domain/upgrade');
const { ConflictError, NotFoundError } = require('../lib/errors');
const { upgradeSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const paymentRepository = require('../repositories/payment.repository');
const tripRepository = require('../repositories/trip.repository');
const upgradeRepository = require('../repositories/upgrade.repository');
const { TRANSACTION_OPTIONS } = require('./seatSale.service');

const HOUR_MS = 60 * 60_000;

/** Which trains the list shows: they leave soon, or are not at the end yet. */
const LIST = { hoursBefore: 2, longestHours: 24, hoursAfterEnd: 3 };

/**
 * Creates the service for the pages of the TTE, the person who checks the tickets on
 * the train (R1.10, R1.11, R1.12, BR-07).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {string} needs.websiteUrl for the links in the SMS
 * @param {() => Date} needs.now
 */
function createTteService({
  prisma,
  seatUpgradeService,
  smsSender,
  websiteUrl,
  now,
}) {
  const getLastStop = ({ train }) => train.stops.length - 1;

  /** The rules of domain/upgrade.js need the stops and the day side by side. */
  const toRoute = ({ serviceDate, currentStopIndex, train }) => ({
    serviceDate,
    currentStopIndex,
    stops: train.stops,
  });

  /** Where the train should be, next to where a TTE has really seen it. */
  function describeTimetable(trip) {
    const { phase, stopIndex, time } = getTimetablePosition(
      toRoute(trip),
      now(),
    );
    const { stops } = trip.train;

    return {
      phase,
      station: stops[stopIndex].station.code,
      next: stops[stopIndex + 1]?.station.code ?? null,
      time,
    };
  }

  function describeTrain(trip) {
    const { id, train, departureAt, currentStopIndex } = trip;
    const { stops, ...names } = train;

    return {
      id,
      train: names,
      departureAt,
      timetable: describeTimetable(trip),
      from: stops[0].station.code,
      to: stops.at(-1).station.code,
      // Where the train is, or null before the start.
      position: stops[currentStopIndex]?.station.code ?? null,
      isAtEnd: currentStopIndex === stops.length - 1,
    };
  }

  /** The trains that a TTE may be working on now. */
  async function listTrips() {
    const time = now().getTime();
    const trips = await tripRepository.findTripsByDeparture(prisma, {
      from: new Date(time - LIST.longestHours * HOUR_MS),
      until: new Date(time + LIST.hoursBefore * HOUR_MS),
    });

    return trips
      .filter(
        (trip) =>
          trip.currentStopIndex !== getLastStop(trip) &&
          getPlannedTime(toRoute(trip), getLastStop(trip)).getTime() >
            time - LIST.hoursAfterEnd * HOUR_MS,
      )
      .map(describeTrain);
  }

  /** @throws {NotFoundError} also for a cancelled train: nobody is on it */
  async function findTrip(tripId) {
    const trip = await tripRepository.findTripWithCoaches(prisma, tripId);
    if (!trip || trip.cancelledAt) {
      throw new NotFoundError('There is no such train.');
    }

    return trip;
  }

  /** What the TTE can do for a standing passenger now. */
  async function describeStanding(booking) {
    const { from, to, seats } = describeBooking(booking);
    const newest = booking.upgrades.at(-1);
    const isPaying = newest?.status === 'HELD' && newest.expiresAt > now();
    const seat = isPaying
      ? null
      : await seatUpgradeService.findSeatFor(booking);

    return {
      bookingId: booking.id,
      passenger: describePassenger(getPassenger(booking)),
      place: seats[0].label,
      from: from.code,
      to: to.code,
      isPaying,
      freeSeat: seat && labelSeat(seat, booking.classCode),
    };
  }

  const labelSeat = ({ coachCode, seatNumber }, classCode) =>
    formatPlaceLabel({ coach: { code: coachCode }, seatNumber }, classCode);

  /**
   * One train: where it is, its coaches, and who stands.
   *
   * @param {number} tripId
   * @throws {NotFoundError}
   */
  async function getTrip(tripId) {
    const trip = await findTrip(tripId);
    const { currentStopIndex } = trip;
    const route = toRoute(trip);
    const next = getNextStop(route);
    const standing =
      currentStopIndex === null
        ? []
        : await bookingRepository.findStandingTickets(
            prisma,
            tripId,
            currentStopIndex,
          );

    return {
      ...describeTrain(trip),
      stops: route.stops.map(({ station }, index) => ({
        code: station.code,
        plannedAt: getPlannedTime(route, index),
        isReached: currentStopIndex !== null && index <= currentStopIndex,
      })),
      // The button "Arrived". null at the last station.
      next: next && {
        ...next,
        code: route.stops[next.stopIndex].station.code,
        isOpen: next.plannedAt <= now(),
      },
      coaches: trip.coaches.map(({ id, code, classCode, isExtra }) => ({
        id,
        code,
        class: classCode,
        isExtra,
      })),
      standing: await Promise.all(standing.map(describeStanding)),
      upgradePaisa: UPGRADE.PRICE_PAISA,
    };
  }

  /**
   * The seats of one coach from the current station on, with their passengers
   * (R1.10). NID and phone are hidden, like everywhere (DB5).
   *
   * @param {number} tripId
   * @param {number} coachId
   * @throws {NotFoundError}
   */
  async function getCoach(tripId, coachId) {
    const trip = await findTrip(tripId);
    const coach = trip.coaches.find(({ id }) => id === coachId);
    if (!coach) {
      throw new NotFoundError('This train has no such coach.');
    }
    const { stops } = trip.train;
    const position = trip.currentStopIndex ?? 0;
    const reservations = await bookingRepository.findNextReservations(
      prisma,
      coachId,
      position,
    );
    const bySeat = new Map(
      reservations.map((reservation) => [reservation.seatNumber, reservation]),
    );

    function describeSeat(seatNumber) {
      const label = formatSeatLabel(coach.code, coach.classCode, seatNumber);
      const reservation = bySeat.get(seatNumber);
      if (!reservation) {
        return { seatNumber, label, state: 'FREE', freeUntil: null };
      }
      const { segmentIndex, bookingSeat } = reservation;
      if (segmentIndex > position) {
        return {
          seatNumber,
          label,
          state: 'FREE',
          freeUntil: stops[segmentIndex].station.code,
        };
      }
      const { booking } = bookingSeat;
      // Also the seat that a standing passenger is paying for at this moment.
      if (isHold(booking.status) || booking.isStanding) {
        return { seatNumber, label, state: 'IN_PROGRESS' };
      }

      return {
        seatNumber,
        label,
        state: 'TAKEN',
        passenger: describePassenger(getPassenger(booking)),
        from: stops[booking.fromStopIndex].station.code,
        to: stops[booking.toStopIndex].station.code,
      };
    }

    return {
      id: coach.id,
      code: coach.code,
      class: coach.classCode,
      seats: Array.from({ length: coach.seatCount }, (_, index) =>
        describeSeat(index + 1),
      ),
    };
  }

  /**
   * "Arrived": the train has reached its next station (R8.5). All standing
   * passengers for whom a seat is free now get one message.
   *
   * @param {number} tripId
   * @param {number} stopIndex the one that the TTE has seen on the page. So a second click, or a second TTE, never skips a station.
   * @throws {NotFoundError | ConflictError}
   */
  async function arrive(tripId, stopIndex) {
    const trip = await findTrip(tripId);
    const next = getNextStop(toRoute(trip));
    if (next?.stopIndex !== stopIndex) {
      throw alreadyMoved();
    }
    if (next.plannedAt > now()) {
      throw new ConflictError(
        'TOO_EARLY',
        'It is too early. You can press this from the time in the timetable on.',
      );
    }

    // Seats that nobody has paid for in time are free for the others now.
    await seatUpgradeService.expireOverdue(tripId);
    const offers = await prisma.$transaction(
      (tx) => moveAndOffer(tx, trip, stopIndex),
      TRANSACTION_OPTIONS,
    );
    // After the transaction: a problem with one SMS must not stop the train.
    for (const { booking, seat } of offers) {
      await sendSms(booking, seat);
    }
  }

  const alreadyMoved = () =>
    new ConflictError(
      'ALREADY_MOVED',
      'Somebody has already pressed this. Please look at the page again.',
    );

  /** @returns {Promise<{ booking: object, seat: object }[]>} who gets a message */
  async function moveAndOffer(tx, { id, currentStopIndex }, stopIndex) {
    const lockedIds = await upgradeRepository.lockStandingBookings(tx, id);
    const hasMoved = await tripRepository.moveToStop(tx, id, {
      from: currentStopIndex,
      to: stopIndex,
    });
    if (!hasMoved) {
      throw alreadyMoved();
    }

    const offers = [];
    for (const booking of await bookingRepository.findStandingTickets(
      tx,
      id,
      stopIndex,
    )) {
      const isPaying = booking.upgrades.at(-1)?.status === 'HELD';
      const seat =
        lockedIds.includes(booking.id) && !isPaying
          ? await seatUpgradeService.findSeatFor(booking, tx)
          : null;
      if (seat) {
        offers.push({ booking, seat });
      }
    }
    await emailOutboxRepository.insertEmails(
      tx,
      offers
        .filter(({ booking }) => booking.user)
        .map(({ booking }) => ({
          bookingId: booking.id,
          type: 'UPGRADE_OFFER',
          stopIndex,
          toEmail: booking.user.email,
          sendAfter: now(),
        })),
    );

    return offers;
  }

  async function sendSms(booking, seat) {
    const { id, user, classCode } = booking;
    try {
      await smsSender.send({
        userId: user?.id ?? null,
        phone: getPassenger(booking).phone,
        text: upgradeSms({
          ...describeBooking(booking),
          seat: labelSeat(seat, classCode),
          pricePaisa: UPGRADE.PRICE_PAISA,
          upgradeUrl: user && `${websiteUrl}/bookings/${id}/upgrade`,
        }),
      });
    } catch (error) {
      console.error(`SMS for booking ${id} was not sent:`, error.message);
    }
  }

  /**
   * Looks for the ticket of a passenger on this train (R1.10).
   *
   * @param {number} tripId
   * @param {string} pnr
   * @throws {NotFoundError}
   */
  async function findTicket(tripId, pnr) {
    const trip = await findTrip(tripId);
    const booking = await bookingRepository.findByPnr(prisma, pnr);
    if (booking?.trip.id !== tripId) {
      throw new NotFoundError('This train has no ticket with this PNR.');
    }
    const { from, to, seats, isStanding } = describeBooking(booking);

    return {
      pnr,
      isValid: booking.status === 'CONFIRMED',
      // The ticket is real, but maybe for another part of the route.
      isOnTrain: isOnTrain(booking, trip.currentStopIndex),
      isStanding,
      class: booking.classCode,
      passenger: describePassenger(getPassenger(booking)),
      places: seats.map(({ label }) => label),
      from: from.code,
      to: to.code,
    };
  }

  /**
   * The TTE takes 50 taka in cash, and the passenger gets a seat (R1.12).
   *
   * @param {number} staffId
   * @param {number} tripId
   * @param {number} bookingId
   * @returns {Promise<{ seat: string, pricePaisa: number }>}
   * @throws {NotFoundError | ConflictError}
   */
  async function sellUpgrade(staffId, tripId, bookingId) {
    await seatUpgradeService.sellOnBoard(
      { tripId, bookingId, staffId },
      (tx, upgrade) => {
        // Our own number. No payment company knows it.
        const receipt = randomUUID();
        return paymentRepository.insertPayment(tx, {
          bookingId,
          upgradeId: upgrade.id,
          provider: 'CASH',
          status: 'PAID',
          idempotencyKey: receipt,
          tranId: receipt,
          valId: receipt,
          amountPaisa: upgrade.pricePaisa,
          createdAt: now(),
          finishedAt: now(),
        });
      },
    );
    const booking = await bookingRepository.findById(prisma, bookingId);

    return {
      seat: describeBooking(booking).seats[0].label,
      pricePaisa: UPGRADE.PRICE_PAISA,
    };
  }

  /**
   * The cash that this TTE has taken today.
   *
   * @param {number} staffId
   */
  async function listCash(staffId) {
    const today = toServiceDate(now());
    const upgrades = await upgradeRepository.findDoneBy(prisma, staffId, {
      from: toMoment(today, 0),
      until: toMoment(addDays(today, 1), 0),
    });

    return {
      upgrades: upgrades.map((upgrade) => ({
        id: upgrade.id,
        train: upgrade.booking.trip.train,
        seat: formatPlaceLabel(upgrade, UPGRADE.CLASS_CODE),
        pricePaisa: upgrade.pricePaisa,
        paidAt: upgrade.endedAt,
      })),
      cashPaisa: upgrades.reduce(
        (total, { pricePaisa }) => total + pricePaisa,
        0,
      ),
    };
  }

  return {
    arrive,
    findTicket,
    getCoach,
    getTrip,
    listCash,
    listTrips,
    sellUpgrade,
  };
}

module.exports = { createTteService };
