const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { countFreePlaces, getStandingPhase } = require('../domain/standing');
const bookingRepository = require('../repositories/booking.repository');
const standingRepository = require('../repositories/standing.repository');
const ticketCounterRepository = require('../repositories/ticketCounter.repository');
const tripRepository = require('../repositories/trip.repository');

/**
 * @typedef {object} TripJourney
 * @property {number} tripId
 * @property {Date} originDepartureAt when the train leaves its origin
 * @property {Date} departureAt when it leaves the passenger's station
 * @property {number[]} stopKms
 * @property {number} fromIndex
 * @property {number} toIndex
 * @property {{ code: string, isExtra: boolean, seatCount: number }[]} classes XTRA coaches of a class are their own line
 */

/** A line of the search: one class, with normal or with XTRA coaches. */
const toKey = (tripId, classCode, isExtra) =>
  `${tripId}:${classCode}:${isExtra}`;

/**
 * Creates the service that counts free seats (R2.6, R8.1). The search and the
 * seat map both use it, so they can never show different numbers.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {() => Date} needs.now
 */
function createSeatAvailabilityService({ prisma, now }) {
  /**
   * How many seats of one class a passenger can buy now (R7).
   *
   * @param {TripJourney} journey
   * @param {import('../domain/salesWindow').SalesPhase} phase
   * @param {{ seatCount: number, taken: number, usedQuota: number }} seats
   */
  function countFreeSeats(journey, phase, { seatCount, taken, usedQuota }) {
    const { stopKms, fromIndex, toIndex } = journey;

    if (phase === 'OPEN') {
      return seatCount - taken;
    }
    if (phase === 'QUOTA' && toIndex === stopKms.length - 1) {
      // A removed XTRA coach makes the quota smaller, maybe below what is sold.
      return Math.max(
        0,
        calculateQuotas(stopKms, seatCount)[fromIndex] - usedQuota,
      );
    }
    return 0;
  }

  /**
   * How many standing tickets a passenger can buy now (BR-21).
   *
   * @returns {{ phase: string, freePlaces: number } | null} null when the train has no SHOVAN coach
   */
  function describeStanding(coaches, trip, channel) {
    if (coaches.length === 0) {
      return null;
    }
    const phase = getStandingPhase(trip, now(), channel);

    return {
      phase,
      freePlaces: phase === 'OPEN' ? countFreePlaces(coaches) : 0,
    };
  }

  /**
   * Adds the free seats to every class of every journey, and the free standing
   * places. Four queries, also for many journeys.
   *
   * @template {TripJourney} T
   * @param {T[]} journeys
   * @param {import('../domain/fare').BookingChannel} [channel]
   * @returns {Promise<(T & { phase: string, standing: { phase: string, freePlaces: number } | null, classes: { code: string, isExtra: boolean, seatCount: number, freeSeats: number }[] })[]>}
   */
  async function addFreeSeats(journeys, channel) {
    const tripIds = journeys.map(({ tripId }) => tripId);
    const [takenRows, quotaRows, cancelledIds, standingCoaches] =
      await Promise.all([
        bookingRepository.countTakenSeats(prisma, journeys, now()),
        ticketCounterRepository.findUsedQuotas(prisma, tripIds, now()),
        // Asked each time: the search may have the trips from the cache (BR-30).
        tripRepository.findCancelledIds(prisma, tripIds),
        // For up to a minute, this has holds that are over, until the job ends them.
        standingRepository.findStandingCoaches(prisma, journeys),
      ]);
    const takenByClass = new Map(
      takenRows.map((row) => [
        toKey(row.tripId, row.classCode, row.isExtra),
        row.taken,
      ]),
    );
    const usedByStation = new Map(
      quotaRows.map((row) => [
        `${toKey(row.tripId, row.classCode, row.isExtra)}:${row.boardingStopIndex}`,
        row.used,
      ]),
    );

    return journeys.map((journey) => {
      const { tripId, fromIndex, originDepartureAt, departureAt } = journey;
      const trip = {
        departureAt: originDepartureAt,
        boardingAt: departureAt,
        isCancelled: cancelledIds.has(tripId),
      };
      const phase = getSalesPhase(trip, now(), channel);

      return {
        ...journey,
        phase,
        standing: describeStanding(
          standingCoaches.filter((coach) => coach.tripId === tripId),
          trip,
          channel,
        ),
        classes: journey.classes.map(({ code, isExtra, seatCount }) => {
          const key = toKey(tripId, code, isExtra);

          return {
            code,
            isExtra,
            seatCount,
            freeSeats: countFreeSeats(journey, phase, {
              seatCount,
              taken: takenByClass.get(key) ?? 0,
              usedQuota: usedByStation.get(`${key}:${fromIndex}`) ?? 0,
            }),
          };
        }),
      };
    });
  }

  return { addFreeSeats };
}

module.exports = { createSeatAvailabilityService };
