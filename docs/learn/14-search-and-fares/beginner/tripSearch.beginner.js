// BEGINNER VERSION, only for learning. Production: backend/src/services/tripSearch.service.js
// It finds the right trains, but asks the database about 4 times for each train of
// two days, and it has no cache. 2 of 38 tests of travel.test.js and health.test.js fail.

const { calculateFare } = require('../domain/fare');
const { calculateQuotas } = require('../domain/quota');
const { getSalesPhase } = require('../domain/salesWindow');
const { ValidationError } = require('../lib/errors');

function createTripSearchService({ prisma, now }) {
  async function search({ from, to, date }) {
    const day = new Date(date + 'T00:00:00Z');
    const dayBefore = new Date(day.getTime() - 24 * 60 * 60 * 1000);

    // Only today and the next 10 days.
    const today = new Date(now().getTime() + 6 * 60 * 60 * 1000);
    today.setUTCHours(0, 0, 0, 0);
    const lastDay = new Date(today.getTime() + 10 * 24 * 60 * 60 * 1000);
    if (day < today || day > lastDay) {
      throw new ValidationError({ date: 'is not on sale' });
    }

    const fromStation = await prisma.station.findUnique({
      where: { code: from },
    });
    if (!fromStation) {
      throw new ValidationError({ from: 'is not a known station' });
    }
    const toStation = await prisma.station.findUnique({ where: { code: to } });
    if (!toStation) {
      throw new ValidationError({ to: 'is not a known station' });
    }

    // Look at every trip of the two days, one by one.
    const trips = await prisma.trip.findMany({
      where: { serviceDate: { in: [dayBefore, day] } },
    });
    const results = [];
    for (const trip of trips) {
      const train = await prisma.train.findUnique({
        where: { id: trip.trainId },
      });
      const stops = await prisma.trainStop.findMany({
        where: { trainId: trip.trainId },
        orderBy: { stopIndex: 'asc' },
      });
      const fromIndex = stops.findIndex((s) => s.stationId === fromStation.id);
      const toIndex = stops.findIndex((s) => s.stationId === toStation.id);
      if (fromIndex === -1 || toIndex === -1 || fromIndex > toIndex) {
        continue;
      }

      // The time in Dhaka is 6 hours before UTC.
      const toTime = (minutes, dayOffset) =>
        new Date(
          trip.serviceDate.getTime() +
            (minutes + dayOffset * 24 * 60 - 6 * 60) * 60 * 1000,
        );
      const boardingAt = toTime(
        stops[fromIndex].departMin,
        stops[fromIndex].departDayOffset,
      );
      const arrivalAt = toTime(
        stops[toIndex].arriveMin,
        stops[toIndex].arriveDayOffset,
      );
      const boardingDay = new Date(boardingAt.getTime() + 6 * 60 * 60 * 1000);
      boardingDay.setUTCHours(0, 0, 0, 0);
      if (boardingDay.getTime() !== day.getTime()) {
        continue;
      }

      if (boardingAt <= now()) {
        continue;
      }

      const phase = getSalesPhase(
        { departureAt: trip.departureAt, boardingAt },
        now(),
      );
      const stopKms = stops.map((s) => s.km);
      const routeKm = stopKms[stopKms.length - 1];

      const coaches = await prisma.coach.findMany({
        where: { tripId: trip.id },
      });
      const seats = {};
      for (const coach of coaches) {
        if (!seats[coach.classCode]) {
          seats[coach.classCode] = 0;
        }
        seats[coach.classCode] += coach.seatCount;
      }
      const classes = [];
      for (const code in seats) {
        let freeSeats = 0;
        if (phase === 'OPEN') {
          freeSeats = seats[code];
        }
        if (phase === 'QUOTA' && toIndex === stops.length - 1) {
          freeSeats = calculateQuotas(stopKms, seats[code])[fromIndex];
        }
        const fare = calculateFare({
          km: stopKms[toIndex] - stopKms[fromIndex],
          routeKm,
          classCode: code,
        });
        classes.push({ code, farePaisa: fare.totalPaisa, freeSeats });
      }

      results.push({
        id: trip.id,
        train: {
          number: train.number,
          nameEn: train.nameEn,
          nameBn: train.nameBn,
        },
        departureAt: boardingAt,
        arrivalAt,
        classes,
      });
    }

    results.sort((a, b) => a.departureAt - b.departureAt);
    return results;
  }

  return { search };
}

module.exports = { createTripSearchService };
