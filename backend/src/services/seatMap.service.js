const { MAX_TICKETS_PER_DAY, STANDING } = require('../config/business');
const { calculateFare } = require('../domain/fare');
const { getWaitUntil } = require('../domain/holdWait');
const { findJourney, getSegments } = require('../domain/journey');
const { isRefundable } = require('../domain/refundPolicy');
const { buildCoachGrid, formatPlace } = require('../domain/seatLayouts');
const { toServiceDate } = require('../domain/serviceDate');
const { NotFoundError, ValidationError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const tripRepository = require('../repositories/trip.repository');

/**
 * What a user sees on a seat (R26, BR-44). Seats without a state are free.
 *
 * - BOOKED: somebody has paid for it (orange)
 * - IN_PROGRESS: somebody else is holding it (green)
 * - MINE: this user is holding it (dark)
 *
 * @typedef {'BOOKED' | 'IN_PROGRESS' | 'MINE'} SeatState
 */

/** Different people can have one seat on different parts of the route. Then the first one here counts. */
const STRONGEST_FIRST = ['BOOKED', 'IN_PROGRESS', 'MINE'];

/** @returns {SeatState} */
function getSeatState({ status, userId }, viewerId) {
  if (status === 'CONFIRMED') {
    return 'BOOKED';
  }
  return userId === viewerId ? 'MINE' : 'IN_PROGRESS';
}

/**
 * All seats of each class, in the order of the coaches. XTRA coaches of a class
 * are their own line, because they have another price (BR-40).
 */
function sumSeatsByClass(coaches) {
  const lines = new Map();
  for (const { classCode, isExtra, seatCount } of coaches) {
    const key = `${classCode}:${isExtra}`;
    const line = lines.get(key) ?? { code: classCode, isExtra, seatCount: 0 };
    lines.set(key, { ...line, seatCount: line.seatCount + seatCount });
  }

  return [...lines.values()];
}

function getFare({ stopKms, fromIndex, toIndex }, classCode, sale) {
  return calculateFare({
    km: stopKms[toIndex] - stopKms[fromIndex],
    routeKm: stopKms.at(-1),
    classCode,
    ...sale,
  }).totalPaisa;
}

/**
 * Creates the service for the seat map of a trip. It is never cached (BR-30).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('./seatAvailability.service').createSeatAvailabilityService>} needs.seatAvailabilityService
 * @param {() => Date} needs.now
 */
function createSeatMapService({
  prisma,
  bookingLifecycle,
  seatAvailabilityService,
  now,
}) {
  /** The taken seats of every coach, for example { 12: 'BOOKED' }. */
  async function findSeatStates(coachIds, segments, viewerId) {
    const reservations = await bookingRepository.findReservations(
      prisma,
      coachIds,
      segments,
    );
    const statesByCoach = new Map(coachIds.map((id) => [id, {}]));

    for (const reservation of reservations) {
      const states = statesByCoach.get(reservation.coachId);
      const both = [
        states[reservation.seatNumber],
        getSeatState(reservation, viewerId),
      ];
      states[reservation.seatNumber] = STRONGEST_FIRST.find((state) =>
        both.includes(state),
      );
    }

    return statesByCoach;
  }

  /**
   * How much this user can buy now. The counter does not know the customer yet, so
   * it can choose 4 seats. The sale checks the NID.
   */
  async function findLimits(viewerId, tripId) {
    if (!viewerId) {
      return { ticketsLeftToday: MAX_TICKETS_PER_DAY, waitMs: 0 };
    }
    const [ticketCount, oldBookings] = await Promise.all([
      ticketCounterRepository.countUserTickets(prisma, {
        userId: viewerId,
        purchaseDate: toServiceDate(now()),
      }),
      bookingRepository.findOldBookings(prisma, { userId: viewerId, tripId }),
    ]);

    return {
      ticketsLeftToday: MAX_TICKETS_PER_DAY - ticketCount,
      // After unpaid holds, this user must wait on this train (BR-32).
      waitMs: Math.max(0, (getWaitUntil(oldBookings) ?? now()) - now()),
    };
  }

  /**
   * Shows all seats of one class for one journey (R3.1, R26): the normal coaches,
   * or the XTRA coaches.
   *
   * @param {number | null} viewerId the user who looks at it. null = the counter: it sells for other people
   * @param {{ tripId: number, from: string, to: string, class: string, isExtra: boolean }} input
   * @throws {NotFoundError | ValidationError}
   */
  async function getSeatMap(viewerId, input) {
    const { tripId, from, to, class: classCode, isExtra } = input;
    // So that seats and tickets whose time is over are free at once (BR-37).
    await bookingLifecycle.expireOverdue({
      tripId,
      ...(viewerId && { userId: viewerId }),
    });
    const trip = await tripRepository.findTripWithCoaches(prisma, tripId);
    if (!trip) {
      throw new NotFoundError('There is no such trip.');
    }
    const { stops, ...train } = trip.train;
    const journey = findJourney(
      { serviceDate: trip.serviceDate, stops },
      from,
      to,
    );
    if (!journey) {
      throw new ValidationError({ to: 'is not on the way of this train' });
    }
    const coaches = trip.coaches.filter(
      (coach) => coach.classCode === classCode && coach.isExtra === isExtra,
    );
    if (coaches.length === 0) {
      throw new ValidationError({ class: 'is not on this train' });
    }

    const channel = viewerId ? 'ONLINE' : 'COUNTER';
    const [[{ phase, classes, standing }], statesByCoach, limits] =
      await Promise.all([
        seatAvailabilityService.addFreeSeats(
          [
            {
              ...journey,
              tripId,
              originDepartureAt: trip.departureAt,
              classes: sumSeatsByClass(trip.coaches),
            },
          ],
          channel,
        ),
        findSeatStates(
          coaches.map(({ id }) => id),
          getSegments(journey),
          viewerId,
        ),
        findLimits(viewerId, tripId),
      ]);
    const { aisleAfterColumn, gapsAfterRows, rows } = buildCoachGrid(classCode);

    return {
      train,
      departureAt: journey.departureAt,
      arrivalAt: journey.arrivalAt,
      phase,
      // The user must know it before the purchase (BR-40).
      isRefundable: isRefundable({ isExtra, trip }),
      ...limits,
      classes: classes.map((line) => ({
        code: line.code,
        isExtra: line.isExtra,
        freeSeats: line.freeSeats,
        farePaisa: getFare(journey, line.code, {
          isExtra: line.isExtra,
          isHoliday: trip.specialOccasion,
          channel,
        }),
      })),
      // One person without a seat, in a SHOVAN coach (R12). null = not on this train.
      standing: standing && {
        ...standing,
        farePaisa: getFare(journey, STANDING.CLASS_CODE, {
          isStanding: true,
          isHoliday: trip.specialOccasion,
          channel,
        }),
      },
      // All coaches of one class look the same, so the layout is sent only once.
      layout: {
        aisleAfterColumn,
        gapsAfterRows,
        rows: rows.map((row) =>
          row.map(({ seatNumber }) =>
            seatNumber === null
              ? null
              : { seatNumber, place: formatPlace(classCode, seatNumber) },
          ),
        ),
      },
      coaches: coaches.map(({ id, code, seatCount }) => {
        const takenSeats = statesByCoach.get(id);
        // More than 48 hours before, this can be more than the station may sell
        // (freeSeats of the class).
        const freeSeats = seatCount - Object.keys(takenSeats).length;

        return { id, code, seatCount, freeSeats, takenSeats };
      }),
    };
  }

  return { getSeatMap };
}

module.exports = { createSeatMapService };
