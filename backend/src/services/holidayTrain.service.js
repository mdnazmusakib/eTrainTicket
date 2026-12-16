const { TRIP_DAYS } = require('../config/business');
const { getCoachClass } = require('../domain/coachClasses');
const { listDates } = require('../domain/extraCoaches');
const { buildHolidayStops, getNextNumber } = require('../domain/holidayTrain');
const { isNightTrain } = require('../domain/nightTrain');
const {
  addDays,
  toDayText,
  toMoment,
  toServiceDate,
} = require('../domain/serviceDate');
const {
  formatStopTime,
  parseStopTime,
  toStopInfo,
} = require('../domain/stopTime');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');
const holidayTrainRepository = require('../repositories/holidayTrain.repository');
const trainRepository = require('../repositories/train.repository');
const tripRepository = require('../repositories/trip.repository');
const { buildHolidayTrip } = require('./tripGeneration.service');

// WHY longer than Prisma's 2 and 5 seconds: the job that creates trips may work
// with the holiday trains for some seconds.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/** A stop as the database saves it, without the names of the station. */
const toStopRow = (stop, stopIndex) => ({
  stopIndex,
  stationId: stop.stationId,
  km: stop.km,
  arriveMin: stop.arriveMin,
  arriveDayOffset: stop.arriveDayOffset,
  departMin: stop.departMin,
  departDayOffset: stop.departDayOffset,
});

/**
 * Creates the service with which the organizer creates trains for a holiday
 * (R2.3, BR-40).
 *
 * WHY a holiday train is a normal row in Train, with its own stops: the search,
 * the seats, the payment and the ticket then work without any change.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createHolidayTrainService({ prisma, bookingLifecycle, events, now }) {
  const getTime = () => ({ now: now(), today: toServiceDate(now()) });

  /**
   * The timetable of a normal train with the new start and only these stations.
   *
   * @param {{ copyFrom: number, startTime: string, stationCodes: string[] }} wish
   * @throws {ValidationError}
   */
  async function copyStops({ copyFrom, startTime, stationCodes }) {
    const stops = await trainRepository.findStopsToCopy(prisma, copyFrom);
    if (!stops) {
      throw new ValidationError({ copyFrom: 'is not a normal train' });
    }
    const route = new Set(stops.map(({ station }) => station.code));
    if (!stationCodes.every((code) => route.has(code))) {
      throw new ValidationError({ stations: 'are not all on this route' });
    }

    return buildHolidayStops(stops, {
      stationCodes,
      startMin: parseStopTime(startTime).minutes,
    });
  }

  /**
   * Shows the new timetable. Nothing is saved. The page asks here, so the rule
   * for the times exists only once.
   *
   * @param {{ copyFrom: number, startTime: string, stationCodes: string[] }} wish
   * @returns {Promise<{ isNight: boolean, stops: ReturnType<typeof toStopInfo>[] }>} isNight = it may have berths (BR-16)
   * @throws {ValidationError}
   */
  async function preview(wish) {
    const stops = await copyStops(wish);

    return { isNight: isNightTrain(stops), stops: stops.map(toStopInfo) };
  }

  /** @throws {ValidationError | ConflictError} */
  function checkPlan({ coaches, firstDate }, stops) {
    const hasBerths = coaches.some(
      ({ classCode }) => getCoachClass(classCode).hasBerths,
    );
    if (hasBerths && !isNightTrain(stops)) {
      throw new ValidationError({
        coaches: 'have berths, and these are only for night trains',
      });
    }
    if (firstDate < toServiceDate(now())) {
      throw new ValidationError({ firstDate: 'must not be in the past' });
    }
    if (toMoment(firstDate, stops[0].departMin) <= now()) {
      throw new ConflictError(
        'TRIP_HAS_LEFT',
        'On the first day, this start time is already over.',
      );
    }
  }

  /**
   * Creates a holiday train, with the trips of all days that have trips now. The
   * job creates the later days.
   *
   * @param {object} input checked by holidayTrainSchema
   * @param {number} input.copyFrom number of the normal train
   * @param {string} input.startTime for example "08:30"
   * @param {string[]} input.stationCodes the stations that stay
   * @param {string} input.nameEn
   * @param {string} input.nameBn
   * @param {{ classCode: string, count: number }[]} input.coaches
   * @param {Date} input.firstDate
   * @param {Date} input.lastDate
   * @returns {Promise<number>} its number
   * @throws {ValidationError | ConflictError}
   */
  async function add(input) {
    const { nameEn, nameBn, coaches, firstDate, lastDate } = input;
    const stops = await copyStops(input);
    checkPlan(input, stops);
    const lastTripDate = addDays(toServiceDate(now()), TRIP_DAYS - 1);

    return prisma.$transaction(async (tx) => {
      // First the lock, then the question. Without it, two organizers could both
      // read 901 and both want 902.
      const number = getNextNumber(
        await holidayTrainRepository.lockAndFindLastNumber(tx),
      );
      if (number === null) {
        throw new ConflictError(
          'NO_HOLIDAY_NUMBER',
          'All numbers for holiday trains (901 to 999) are used.',
        );
      }

      const id = await holidayTrainRepository.insertHolidayTrain(
        tx,
        { number, nameEn, nameBn, isNightComputed: isNightTrain(stops) },
        stops.map(toStopRow),
        { firstDate, lastDate, createdAt: now(), coaches },
      );
      const train = { id, departMin: stops[0].departMin, coaches };
      await tripRepository.insertNewTrips(
        tx,
        listDates(firstDate, lastDate)
          .filter((date) => date <= lastTripDate)
          .map((date) => buildHolidayTrip(train, date)),
      );

      return number;
    }, TRANSACTION_OPTIONS);
  }

  /**
   * Ends a holiday train, and removes every day on which nobody has a seat. The
   * other days still run: the organizer can cancel them, and everybody gets 100%
   * back. The same call later removes what has become empty.
   *
   * @param {number} number
   * @returns {Promise<{ removedDays: number, keptDays: number }>}
   * @throws {NotFoundError}
   */
  async function remove(number) {
    // Holds that are over must not keep a day. The job comes once a minute.
    await bookingLifecycle.expireOverdue();

    const { tripIds, removedIds } = await prisma.$transaction(async (tx) => {
      // Also waits for the job: it may be creating a new day just now.
      const id = await holidayTrainRepository.endHolidayTrain(
        tx,
        number,
        now(),
      );
      if (id === null) {
        throw new NotFoundError('There is no holiday train with this number.');
      }

      // Two steps: first wait for the buyers, and then look who has a seat.
      const locked = await holidayTrainRepository.lockTrips(tx, id, now());
      return {
        tripIds: locked,
        removedIds: await holidayTrainRepository.removeEmptyTrips(
          tx,
          locked,
          now(),
        ),
      };
    }, TRANSACTION_OPTIONS);

    // Open seat pages load again.
    removedIds.forEach((tripId) => events.emit('seats.changed', { tripId }));
    return {
      removedDays: removedIds.length,
      keptDays: tripIds.length - removedIds.length,
    };
  }

  /**
   * The holiday trains that the organizer still needs to see.
   *
   * @returns {Promise<{
   *   number: number,
   *   nameEn: string,
   *   from: string,
   *   to: string,
   *   startTime: string,
   *   firstDate: string,
   *   lastDate: string,
   *   isRemoved: boolean,
   *   coaches: { class: string, count: number }[],
   *   busyDates: string[],
   * }[]>} isRemoved = only days with passengers still run
   */
  async function list() {
    const trains = await holidayTrainRepository.findCurrent(prisma, getTime());

    return trains.map(({ train, coaches, ...holiday }) => ({
      number: train.number,
      nameEn: train.nameEn,
      from: train.stops[0].station.nameEn,
      to: train.stops.at(-1).station.nameEn,
      startTime: formatStopTime(train.stops[0].departMin, 0),
      firstDate: toDayText(holiday.firstDate),
      lastDate: toDayText(holiday.lastDate),
      isRemoved: holiday.removedAt !== null,
      coaches: coaches.map(({ classCode, count }) => ({
        class: classCode,
        count,
      })),
      busyDates: train.trips.map(({ serviceDate }) => toDayText(serviceDate)),
    }));
  }

  return { add, list, preview, remove };
}

module.exports = { createHolidayTrainService };
