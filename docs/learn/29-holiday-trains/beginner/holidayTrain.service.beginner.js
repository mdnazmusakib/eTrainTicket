// Study snapshot of task 29 (holiday trains), 2026-12-16. Not maintained, not imported by the app.

const { TRIP_DAYS } = require('../config/business');
const { buildCoachList } = require('../domain/coachComposition');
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
const { parseStopTime, toStopInfo } = require('../domain/stopTime');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');

// Beginner version: one step after the other, and the database directly.
function createHolidayTrainService({ prisma, bookingLifecycle, events, now }) {
  // Copies the stops of a normal train, with the new times.
  async function copyStops({ copyFrom, startTime, stationCodes }) {
    const train = await prisma.train.findFirst({
      where: { number: copyFrom, isSpecial: false },
      include: {
        stops: { orderBy: { stopIndex: 'asc' }, include: { station: true } },
      },
    });
    if (!train) {
      throw new ValidationError({ copyFrom: 'is not a normal train' });
    }
    for (const code of stationCodes) {
      if (!train.stops.some((stop) => stop.station.code === code)) {
        throw new ValidationError({ stations: 'are not all on this route' });
      }
    }
    return buildHolidayStops(train.stops, {
      stationCodes,
      startMin: parseStopTime(startTime).minutes,
    });
  }

  // Shows the new timetable. Nothing is saved.
  async function preview(input) {
    const stops = await copyStops(input);
    return {
      isNight: isNightTrain(stops),
      stops: stops.map((stop) =>
        toStopInfo({
          ...stop,
          station: {
            code: stop.station.code,
            nameEn: stop.station.nameEn,
            nameBn: stop.station.nameBn,
          },
        }),
      ),
    };
  }

  async function add(input) {
    const { nameEn, nameBn, coaches, firstDate, lastDate } = input;
    const stops = await copyStops(input);
    const isNight = isNightTrain(stops);

    for (const { classCode } of coaches) {
      if (getCoachClass(classCode).hasBerths && !isNight) {
        throw new ValidationError({
          coaches: 'have berths, and these are only for night trains',
        });
      }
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

    // Find the next free number.
    const last = await prisma.train.findFirst({
      where: { isSpecial: true },
      orderBy: { number: 'desc' },
    });
    const number = getNextNumber(last ? last.number : null);
    if (number === null) {
      throw new ConflictError(
        'NO_HOLIDAY_NUMBER',
        'All numbers for holiday trains are used.',
      );
    }

    // Save the train, its stops, its period and its coaches.
    const train = await prisma.train.create({
      data: {
        number,
        nameEn,
        nameBn,
        isNightComputed: isNight,
        isSpecial: true,
      },
    });
    for (let index = 0; index < stops.length; index = index + 1) {
      const stop = stops[index];
      await prisma.trainStop.create({
        data: {
          trainId: train.id,
          stopIndex: index,
          stationId: stop.stationId,
          km: stop.km,
          arriveMin: stop.arriveMin,
          arriveDayOffset: stop.arriveDayOffset,
          departMin: stop.departMin,
          departDayOffset: stop.departDayOffset,
        },
      });
    }
    await prisma.holidayTrain.create({
      data: { trainId: train.id, firstDate, lastDate, createdAt: now() },
    });
    for (const { classCode, count } of coaches) {
      await prisma.holidayTrainCoach.create({
        data: { trainId: train.id, classCode, count },
      });
    }

    // Days that have trips now. The job creates the later ones.
    const lastTripDate = addDays(toServiceDate(now()), TRIP_DAYS - 1);
    for (const date of listDates(firstDate, lastDate)) {
      if (date <= lastTripDate) {
        const trip = await prisma.trip.create({
          data: {
            trainId: train.id,
            serviceDate: date,
            departureAt: toMoment(date, stops[0].departMin),
            specialOccasion: true,
          },
        });
        for (const coach of buildCoachList(coaches)) {
          await prisma.coach.create({ data: { ...coach, tripId: trip.id } });
        }
      }
    }
    return number;
  }

  // Takes away every day on which nobody has a seat.
  async function remove(number) {
    const train = await prisma.train.findFirst({
      where: { number, isSpecial: true },
    });
    if (!train) {
      throw new NotFoundError('There is no such holiday train.');
    }
    await bookingLifecycle.expireOverdue();
    await prisma.holidayTrain.update({
      where: { trainId: train.id },
      data: { removedAt: now() },
    });

    const trips = await prisma.trip.findMany({
      where: {
        trainId: train.id,
        removedAt: null,
        cancelledAt: null,
        departureAt: { gt: now() },
      },
    });
    let removedDays = 0;
    let keptDays = 0;
    for (const trip of trips) {
      const reservation = await prisma.seatReservation.findFirst({
        where: { coach: { tripId: trip.id } },
      });
      if (reservation) {
        keptDays = keptDays + 1;
      } else {
        await prisma.trip.update({
          where: { id: trip.id },
          data: { removedAt: now() },
        });
        events.emit('seats.changed', { tripId: trip.id });
        removedDays = removedDays + 1;
      }
    }
    return { removedDays, keptDays };
  }

  // All holiday trains that the organizer still needs to see.
  async function list() {
    const trains = await prisma.holidayTrain.findMany({
      where: { lastDate: { gte: toServiceDate(now()) } },
      orderBy: [{ firstDate: 'asc' }, { trainId: 'asc' }],
      include: {
        coaches: { orderBy: { classCode: 'asc' } },
        train: {
          include: {
            stops: {
              orderBy: { stopIndex: 'asc' },
              include: { station: true },
            },
          },
        },
      },
    });

    const result = [];
    for (const { train, coaches, firstDate, lastDate, removedAt } of trains) {
      const trips = await prisma.trip.findMany({
        where: {
          trainId: train.id,
          removedAt: null,
          cancelledAt: null,
          departureAt: { gt: now() },
        },
        orderBy: { serviceDate: 'asc' },
      });
      if (removedAt !== null && trips.length === 0) {
        continue;
      }
      const busyDates = [];
      for (const trip of trips) {
        const reservation = await prisma.seatReservation.findFirst({
          where: { coach: { tripId: trip.id } },
        });
        if (reservation) {
          busyDates.push(toDayText(trip.serviceDate));
        }
      }
      const firstStop = train.stops[0];
      const lastStop = train.stops[train.stops.length - 1];
      result.push({
        number: train.number,
        nameEn: train.nameEn,
        from: firstStop.station.nameEn,
        to: lastStop.station.nameEn,
        startTime: toStopInfo(firstStop).departure,
        firstDate: toDayText(firstDate),
        lastDate: toDayText(lastDate),
        isRemoved: removedAt !== null,
        coaches: coaches.map(({ classCode, count }) => ({
          class: classCode,
          count,
        })),
        busyDates,
      });
    }
    return result;
  }

  return { add, list, preview, remove };
}

module.exports = { createHolidayTrainService };
