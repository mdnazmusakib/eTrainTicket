const { calculateFare } = require('../domain/fare');
const { findJourney, getSegments } = require('../domain/journey');
const { buildCoachGrid, formatPlace } = require('../domain/seatLayouts');
const { NotFoundError, ValidationError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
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
 * Creates the service for the seat map of a trip. It is never cached (BR-30).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('./seatAvailability.service').createSeatAvailabilityService>} needs.seatAvailabilityService
 */
function createSeatMapService({
  prisma,
  bookingLifecycle,
  seatAvailabilityService,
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
   * Shows all seats of one class for one journey (R3.1, R26).
   *
   * @param {number} viewerId the user who looks at it
   * @param {{ tripId: number, from: string, to: string, class: string }} input
   * @throws {NotFoundError | ValidationError}
   */
  async function getSeatMap(viewerId, { tripId, from, to, class: classCode }) {
    // So that seats whose time is over are free at once (BR-37).
    await bookingLifecycle.expireOverdue({ tripId });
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
    if (trip.coaches.length === 0) {
      throw new ValidationError({ class: 'is not on this train' });
    }

    const { stopKms, fromIndex, toIndex } = journey;
    const [{ phase, classes }] = await seatAvailabilityService.addFreeSeats([
      {
        ...journey,
        tripId,
        originDepartureAt: trip.departureAt,
        classes: [
          {
            code: classCode,
            seatCount: trip.coaches.reduce((sum, c) => sum + c.seatCount, 0),
          },
        ],
      },
    ]);
    const statesByCoach = await findSeatStates(
      trip.coaches.map(({ id }) => id),
      getSegments(journey),
      viewerId,
    );
    const { aisleAfterColumn, gapsAfterRows, rows } = buildCoachGrid(classCode);

    return {
      phase,
      freeSeats: classes[0].freeSeats,
      farePaisa: calculateFare({
        km: stopKms[toIndex] - stopKms[fromIndex],
        routeKm: stopKms.at(-1),
        classCode,
      }).totalPaisa,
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
      coaches: trip.coaches.map(({ id, code, seatCount }) => ({
        id,
        code,
        seatCount,
        takenSeats: statesByCoach.get(id),
      })),
    };
  }

  return { getSeatMap };
}

module.exports = { createSeatMapService };
