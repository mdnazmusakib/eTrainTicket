const { CACHE_SECONDS, TRIP_DAYS } = require('../config/business');
const { calculateFare } = require('../domain/fare');
const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { addDays, toMoment, toServiceDate } = require('../domain/serviceDate');
const { ValidationError } = require('../lib/errors');
const tripRepository = require('../repositories/trip.repository');

/**
 * One train that goes from A to B, as it is saved in the cache. Plain JSON data.
 *
 * @typedef {object} Journey
 * @property {number} tripId
 * @property {{ number: number, nameEn: string, nameBn: string }} train
 * @property {string} originDepartureAt when the train leaves its origin
 * @property {string} departureAt when it leaves the passenger's station
 * @property {string} arrivalAt when it reaches the destination
 * @property {number[]} stopKms
 * @property {number} fromIndex
 * @property {number} toIndex
 * @property {{ code: string, seatCount: number }[]} classes
 */

/**
 * Creates the trip search (R2.5 to R2.8).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/cache').createCache>} needs.cache
 * @param {ReturnType<import('./trainInfo.service').createTrainInfoService>} needs.trainInfoService
 * @param {() => Date} needs.now
 */
function createTripSearchService({ prisma, cache, trainInfoService, now }) {
  /** @throws {ValidationError} when there can be no trip with these values */
  async function checkSearch({ from, to, date }) {
    const today = toServiceDate(now());
    if (date < today || date > addDays(today, TRIP_DAYS - 1)) {
      throw new ValidationError({
        date: 'must be today or in the next 10 days',
      });
    }

    const stations = await trainInfoService.listStations();
    for (const [field, code] of Object.entries({ from, to })) {
      if (!stations.some((station) => station.code === code)) {
        throw new ValidationError({ [field]: 'is not a known station' });
      }
    }
  }

  /**
   * Finds all trains that leave A on this date and reach B later.
   *
   * @returns {Promise<Journey[]>} sorted by departure
   */
  async function loadJourneys({ from, to, date }) {
    // A night train of the day before can leave a later station on this date.
    const trips = await tripRepository.findTripsWithStops(prisma, {
      stationCodes: [from, to],
      serviceDates: [addDays(date, -1), date],
    });

    const journeys = trips
      .map(({ id, serviceDate, departureAt, train }) => {
        const { stops, ...trainInfo } = train;
        const indexOf = (code) =>
          stops.findIndex(({ station }) => station.code === code);
        const [fromIndex, toIndex] = [indexOf(from), indexOf(to)];
        const [boarding, arrival] = [stops[fromIndex], stops[toIndex]];

        return {
          tripId: id,
          train: trainInfo,
          originDepartureAt: departureAt,
          departureAt: toMoment(
            serviceDate,
            boarding.departMin,
            boarding.departDayOffset,
          ),
          arrivalAt: toMoment(
            serviceDate,
            arrival.arriveMin,
            arrival.arriveDayOffset,
          ),
          stopKms: stops.map(({ km }) => km),
          fromIndex,
          toIndex,
        };
      })
      .filter(
        ({ fromIndex, toIndex, departureAt }) =>
          // Also removes trains in the other direction.
          fromIndex < toIndex &&
          toServiceDate(departureAt).getTime() === date.getTime(),
      )
      .sort((a, b) => a.departureAt - b.departureAt);

    const classesByTrip = await tripRepository.countSeatsByClass(
      prisma,
      journeys.map(({ tripId }) => tripId),
    );

    return journeys.map((journey) => ({
      ...journey,
      originDepartureAt: journey.originDepartureAt.toISOString(),
      departureAt: journey.departureAt.toISOString(),
      arrivalAt: journey.arrivalAt.toISOString(),
      classes: classesByTrip.get(journey.tripId),
    }));
  }

  /** How many seats of one class this passenger can buy now (R7). */
  function countFreeSeats({ stopKms, fromIndex, toIndex }, seatCount, phase) {
    if (phase === 'OPEN') {
      return seatCount;
    }
    if (phase === 'QUOTA' && toIndex === stopKms.length - 1) {
      return calculateQuotas(stopKms, seatCount)[fromIndex];
    }
    return 0;
  }

  /** Adds everything that depends on the current time, and the fares. */
  function toSearchResult(journey) {
    const { tripId, train, departureAt, arrivalAt } = journey;
    const { stopKms, fromIndex, toIndex, classes } = journey;
    const phase = getSalesPhase(
      {
        departureAt: new Date(journey.originDepartureAt),
        boardingAt: new Date(departureAt),
      },
      now(),
    );

    return {
      id: tripId,
      train,
      departureAt,
      arrivalAt,
      classes: classes.map(({ code, seatCount }) => ({
        code,
        farePaisa: calculateFare({
          km: stopKms[toIndex] - stopKms[fromIndex],
          routeKm: stopKms.at(-1),
          classCode: code,
        }).totalPaisa,
        freeSeats: countFreeSeats(journey, seatCount, phase),
      })),
    };
  }

  /**
   * Finds the trains from A to B on one date. The date counts at A (BR-12). A
   * train that cannot be booked now is shown with 0 free seats, so nobody thinks
   * that it does not run. Only trains that have left are hidden.
   *
   * @param {{ from: string, to: string, date: string }} input station codes, and for example "2026-12-20"
   * @throws {ValidationError}
   */
  async function search({ from, to, date: dateText }) {
    const date = new Date(`${dateText}T00:00:00Z`);
    await checkSearch({ from, to, date });

    // WHY the result is not saved with fares and free seats: these depend on the
    // time. A saved search must still close at the right second.
    const journeys = await cache.getOrLoad(
      `search:${from}:${to}:${dateText}`,
      CACHE_SECONDS.SEARCH,
      () => loadJourneys({ from, to, date }),
    );

    return journeys
      .filter(({ departureAt }) => new Date(departureAt) > now())
      .map(toSearchResult);
  }

  return { search };
}

module.exports = { createTripSearchService };
