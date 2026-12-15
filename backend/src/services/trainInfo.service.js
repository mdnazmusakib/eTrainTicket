const { CACHE_SECONDS } = require('../config/business');
const { formatStopTime } = require('../domain/stopTime');
const { NotFoundError, ValidationError } = require('../lib/errors');
const stationRepository = require('../repositories/station.repository');
const trainRepository = require('../repositories/train.repository');

/**
 * Creates the service for data that almost never changes: stations and
 * timetables (R18.4, R20).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/cache').createCache>} needs.cache
 * @param {ReturnType<import('./feedback.service').createFeedbackService>} needs.feedbackService
 */
function createTrainInfoService({ prisma, cache, feedbackService }) {
  /** @returns {Promise<{ code: string, nameEn: string, nameBn: string }[]>} sorted by English name */
  function listStations() {
    return cache.getOrLoad('stations', CACHE_SECONDS.TIMETABLE, () =>
      stationRepository.findStations(prisma),
    );
  }

  /**
   * @param {Record<string, string>} codes field name -> station code
   * @throws {ValidationError} for the first unknown station
   */
  async function checkStations(codes) {
    const stations = await listStations();
    for (const [field, code] of Object.entries(codes)) {
      if (!stations.some((station) => station.code === code)) {
        throw new ValidationError({ [field]: 'is not a known station' });
      }
    }
  }

  /** @returns {Promise<{ number: number, nameEn: string, nameBn: string }[]>} sorted by number */
  function listTrains() {
    return cache.getOrLoad('trains', CACHE_SECONDS.TIMETABLE, () =>
      trainRepository.findTrains(prisma),
    );
  }

  /** Shows one stop as people read it, for example "00:50+1". */
  function toStopInfo({
    station,
    km,
    arriveMin,
    arriveDayOffset,
    departMin,
    departDayOffset,
  }) {
    return {
      ...station,
      km,
      arrival: formatStopTime(arriveMin, arriveDayOffset),
      departure: formatStopTime(departMin, departDayOffset),
    };
  }

  /** @throws {NotFoundError} */
  function getTimetable(number) {
    return cache.getOrLoad(
      `train:${number}`,
      CACHE_SECONDS.TIMETABLE,
      async () => {
        const train = await trainRepository.findTimetable(prisma, number);
        if (!train) {
          throw new NotFoundError('There is no train with this number.');
        }

        return { ...train, stops: train.stops.map(toStopInfo) };
      },
    );
  }

  /**
   * The timetable and the route of one train (R20.1, R20.2), and its rating
   * (R11.5).
   *
   * @param {number} number
   * @throws {NotFoundError}
   */
  async function getTrain(number) {
    const train = await getTimetable(number);
    const getRating = await feedbackService.getRatings([number]);

    return { ...train, rating: getRating(number) };
  }

  return { checkStations, getTrain, listStations, listTrains };
}

module.exports = { createTrainInfoService };
