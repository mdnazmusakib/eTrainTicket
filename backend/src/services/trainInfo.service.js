const { CACHE_SECONDS } = require('../config/business');
const { isHolidayNumber } = require('../domain/holidayTrain');
const { toDayText, toServiceDate } = require('../domain/serviceDate');
const { toStopInfo } = require('../domain/stopTime');
const { NotFoundError, ValidationError } = require('../lib/errors');
const holidayTrainRepository = require('../repositories/holidayTrain.repository');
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
 * @param {() => Date} needs.now
 */
function createTrainInfoService({ prisma, cache, feedbackService, now }) {
  const getTime = () => ({ now: now(), today: toServiceDate(now()) });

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
  async function listTrains() {
    // WHY holiday trains are not from the cache: they come and go, and the cache
    // keeps the trains for 1 hour.
    const [trains, holidayTrains] = await Promise.all([
      cache.getOrLoad('trains', CACHE_SECONDS.TIMETABLE, () =>
        trainRepository.findTrains(prisma),
      ),
      holidayTrainRepository.findCurrentNames(prisma, getTime()),
    ]);

    // Their numbers are the highest, so the order is right.
    return [...trains, ...holidayTrains];
  }

  /**
   * When a holiday train runs.
   *
   * @param {number} number
   * @returns {Promise<{ firstDate: string, lastDate: string } | null>} null for a normal train
   * @throws {NotFoundError} when its time is over
   */
  async function getHoliday(number) {
    if (!isHolidayNumber(number)) {
      return null;
    }
    const period = await holidayTrainRepository.findCurrentPeriod(
      prisma,
      number,
      getTime(),
    );
    if (!period) {
      throw new NotFoundError('There is no train with this number.');
    }

    return {
      firstDate: toDayText(period.firstDate),
      lastDate: toDayText(period.lastDate),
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
    const holiday = await getHoliday(number);
    const train = await getTimetable(number);
    const getRating = await feedbackService.getRatings([number]);

    return { ...train, holiday, rating: getRating(number) };
  }

  return { checkStations, getTrain, listStations, listTrains };
}

module.exports = { createTrainInfoService };
