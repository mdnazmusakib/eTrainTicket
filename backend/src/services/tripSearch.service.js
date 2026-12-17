const {
  CACHE_SECONDS,
  SALES_OPEN_DAYS,
  STANDING,
} = require('../config/business');
const { calculateFare } = require('../domain/fare');
const { findJourney } = require('../domain/journey');
const { addDays, toServiceDate } = require('../domain/serviceDate');
const { ValidationError } = require('../lib/errors');
const tripRepository = require('../repositories/trip.repository');

/**
 * One train that goes from A to B, as it is saved in the cache. Plain JSON data.
 *
 * @typedef {object} SavedJourney
 * @property {number} tripId
 * @property {{ number: number, nameEn: string, nameBn: string }} train
 * @property {boolean} isHoliday a holiday train: a higher price, and no refunds
 * @property {string} originDepartureAt when the train leaves its origin
 * @property {string} departureAt when it leaves the passenger's station
 * @property {string} arrivalAt when it reaches the destination
 * @property {number[]} stopKms
 * @property {number} fromIndex
 * @property {number} toIndex
 * @property {{ code: string, isExtra: boolean, seatCount: number }[]} classes
 */

/**
 * Creates the trip search (R2.5 to R2.8).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/cache').createCache>} needs.cache
 * @param {ReturnType<import('./trainInfo.service').createTrainInfoService>} needs.trainInfoService
 * @param {ReturnType<import('./seatAvailability.service').createSeatAvailabilityService>} needs.seatAvailabilityService
 * @param {ReturnType<import('./feedback.service').createFeedbackService>} needs.feedbackService
 * @param {() => Date} needs.now
 */
function createTripSearchService({
  prisma,
  cache,
  trainInfoService,
  seatAvailabilityService,
  feedbackService,
  now,
}) {
  /** @throws {ValidationError} when there can be no trip with these values */
  async function checkSearch({ from, to, date }) {
    const today = toServiceDate(now());
    if (date < today || date > addDays(today, SALES_OPEN_DAYS)) {
      throw new ValidationError({
        date: `must be today or in the next ${SALES_OPEN_DAYS} days`,
      });
    }
    await trainInfoService.checkStations({ from, to });
  }

  /**
   * Finds all trains that leave A on this date and reach B later.
   *
   * @returns {Promise<SavedJourney[]>} sorted by departure
   */
  async function loadJourneys({ from, to, date }) {
    // A night train of the day before can leave a later station on this date.
    const trips = await tripRepository.findTripsWithStops(prisma, {
      stationCodes: [from, to],
      serviceDates: [addDays(date, -1), date],
    });

    const journeys = trips
      .map(({ id, serviceDate, departureAt, specialOccasion, train }) => {
        const { stops, ...trainInfo } = train;
        // null for trains in the other direction.
        const journey = findJourney({ serviceDate, stops }, from, to);

        return (
          journey && {
            tripId: id,
            train: trainInfo,
            isHoliday: specialOccasion,
            originDepartureAt: departureAt,
            ...journey,
          }
        );
      })
      .filter(
        (journey) =>
          journey !== null &&
          toServiceDate(journey.departureAt).getTime() === date.getTime(),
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

  /** Adds the fares and the rating, and leaves out what only the backend needs. */
  function toSearchResult(journey, getRating, channel) {
    const { tripId, train, departureAt, arrivalAt, classes, phase } = journey;
    const { stopKms, fromIndex, toIndex, isHoliday, standing } = journey;
    const getFare = (ticket) =>
      calculateFare({
        km: stopKms[toIndex] - stopKms[fromIndex],
        routeKm: stopKms.at(-1),
        isHoliday,
        channel,
        ...ticket,
      }).totalPaisa;

    return {
      id: tripId,
      train: { ...train, rating: getRating(train.number) },
      departureAt,
      arrivalAt,
      isHoliday,
      isCancelled: phase === 'CANCELLED',
      classes: classes.map(({ code, isExtra, freeSeats }) => ({
        code,
        isExtra,
        farePaisa: getFare({ classCode: code, isExtra }),
        freeSeats,
      })),
      standing: standing && {
        ...standing,
        farePaisa: getFare({
          classCode: STANDING.CLASS_CODE,
          isStanding: true,
        }),
      },
    };
  }

  /**
   * Finds the trains from A to B on one date. The date counts at A (BR-12). A
   * train that cannot be booked now is shown with 0 free seats, so nobody thinks
   * that it does not run. Only trains that have left are hidden.
   *
   * @param {{ from: string, to: string, date: string }} input station codes, and for example "2026-12-20"
   * @param {import('../domain/fare').BookingChannel} [channel] the counter has other prices, and sells longer
   * @throws {ValidationError}
   */
  async function search({ from, to, date: dateText }, channel) {
    const date = new Date(`${dateText}T00:00:00Z`);
    await checkSearch({ from, to, date });

    // WHY the free seats are not saved: they change with every booking and with
    // the time. They are counted for each request (R14.2). The ratings are not
    // saved either (R11.6).
    const journeys = await cache.getOrLoad(
      `search:${from}:${to}:${dateText}`,
      CACHE_SECONDS.SEARCH,
      () => loadJourneys({ from, to, date }),
    );

    const upcoming = journeys
      .map((journey) => ({
        ...journey,
        // The cache returns texts, not dates.
        originDepartureAt: new Date(journey.originDepartureAt),
        departureAt: new Date(journey.departureAt),
      }))
      .filter(({ departureAt }) => departureAt > now());
    const withFreeSeats = await seatAvailabilityService.addFreeSeats(
      upcoming,
      channel,
    );

    const getRating = await feedbackService.getRatings(
      upcoming.map(({ train }) => train.number),
    );

    return withFreeSeats.map((journey) =>
      toSearchResult(journey, getRating, channel),
    );
  }

  return { search };
}

module.exports = { createTripSearchService };
