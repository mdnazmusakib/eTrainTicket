const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const bookingRepository = require('../repositories/booking.repository');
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
 * @property {{ code: string, seatCount: number }[]} classes
 */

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
      return calculateQuotas(stopKms, seatCount)[fromIndex] - usedQuota;
    }
    return 0;
  }

  /**
   * Adds the free seats to every class of every journey. Three queries, also for
   * many journeys.
   *
   * @template {TripJourney} T
   * @param {T[]} journeys
   * @returns {Promise<(T & { phase: string, classes: { code: string, seatCount: number, freeSeats: number }[] })[]>}
   */
  async function addFreeSeats(journeys) {
    const tripIds = journeys.map(({ tripId }) => tripId);
    const [takenRows, quotaRows, cancelledIds] = await Promise.all([
      bookingRepository.countTakenSeats(prisma, journeys, now()),
      ticketCounterRepository.findUsedQuotas(prisma, tripIds, now()),
      // Asked each time: the search may have the trips from the cache (BR-30).
      tripRepository.findCancelledIds(prisma, tripIds),
    ]);
    const takenByClass = new Map(
      takenRows.map((row) => [`${row.tripId}:${row.classCode}`, row.taken]),
    );
    const usedByStation = new Map(
      quotaRows.map((row) => [
        `${row.tripId}:${row.classCode}:${row.boardingStopIndex}`,
        row.used,
      ]),
    );

    return journeys.map((journey) => {
      const { tripId, fromIndex, originDepartureAt, departureAt } = journey;
      const phase = getSalesPhase(
        {
          departureAt: originDepartureAt,
          boardingAt: departureAt,
          isCancelled: cancelledIds.has(tripId),
        },
        now(),
      );

      return {
        ...journey,
        phase,
        classes: journey.classes.map(({ code, seatCount }) => ({
          code,
          seatCount,
          freeSeats: countFreeSeats(journey, phase, {
            seatCount,
            taken: takenByClass.get(`${tripId}:${code}`) ?? 0,
            usedQuota: usedByStation.get(`${tripId}:${code}:${fromIndex}`) ?? 0,
          }),
        })),
      };
    });
  }

  return { addFreeSeats };
}

module.exports = { createSeatAvailabilityService };
