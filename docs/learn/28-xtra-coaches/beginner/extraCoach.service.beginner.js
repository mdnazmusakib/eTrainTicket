// Study snapshot of task 28 (XTRA coaches), 2026-12-16. Not maintained, not imported by the app.

const { MAX_EXTRA_COACHES } = require('../config/business');
const { getCoachClass } = require('../domain/coachClasses');
const { buildExtraCoaches, listDates } = require('../domain/extraCoaches');
const { runsAsNightTrain } = require('../domain/nightTrain');
const { runsOnDate, toServiceDate } = require('../domain/serviceDate');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');

function createExtraCoachService({ prisma, bookingLifecycle, events, now }) {
  // Adds XTRA coaches to a train for some days.
  async function add({
    trainNumber,
    classCode,
    coachCount,
    firstDate,
    lastDate,
  }) {
    const train = await prisma.train.findUnique({
      where: { number: trainNumber },
    });
    if (!train) {
      throw new ValidationError({ trainNumber: 'is not a train' });
    }
    if (getCoachClass(classCode).hasBerths && !runsAsNightTrain(train)) {
      throw new ValidationError({ class: 'is only for night trains' });
    }
    if (firstDate < toServiceDate(now())) {
      throw new ValidationError({ firstDate: 'must not be in the past' });
    }

    const tripsToChange = [];
    let runningDays = 0;

    // Look at every day, one after the other.
    for (const date of listDates(firstDate, lastDate)) {
      if (!runsOnDate(train.offDay, date)) {
        continue;
      }
      runningDays = runningDays + 1;

      const trip = await prisma.trip.findFirst({
        where: { trainId: train.id, serviceDate: date },
        include: { coaches: { where: { removedAt: null } } },
      });

      let extraCount = 0;
      if (trip) {
        if (trip.departureAt <= now()) {
          throw new ConflictError(
            'TRIP_HAS_LEFT',
            'The train of the first day has already left its first station.',
          );
        }
        for (const coach of trip.coaches) {
          if (coach.planId !== null) {
            extraCount = extraCount + 1;
          }
        }
        if (trip.cancelledAt === null) {
          tripsToChange.push(trip);
        }
      } else {
        // This day has no trip yet, so count what is planned.
        const plans = await prisma.extraCoachPlan.findMany({
          where: {
            trainId: train.id,
            removedAt: null,
            firstDate: { lte: date },
            lastDate: { gte: date },
          },
        });
        for (const plan of plans) {
          extraCount = extraCount + plan.coachCount;
        }
      }

      if (extraCount + coachCount > MAX_EXTRA_COACHES) {
        const day = date.toISOString().slice(0, 10);
        throw new ConflictError(
          'TOO_MANY_EXTRA_COACHES',
          `A train can have at most ${MAX_EXTRA_COACHES} XTRA coaches on one day. On ${day}, it has ${extraCount} already.`,
        );
      }
    }
    if (runningDays === 0) {
      throw new ValidationError({
        lastDate: 'this train does not run in this period',
      });
    }

    const plan = await prisma.extraCoachPlan.create({
      data: {
        trainId: train.id,
        classCode,
        coachCount,
        firstDate,
        lastDate,
        createdAt: now(),
      },
    });
    for (const trip of tripsToChange) {
      for (const coach of buildExtraCoaches(plan, trip.coaches)) {
        await prisma.coach.create({ data: { ...coach, tripId: trip.id } });
      }
      events.emit('seats.changed', { tripId: trip.id });
    }
  }

  // Takes the coaches of one plan away, where nobody has a seat.
  async function remove(id) {
    const plan = await prisma.extraCoachPlan.findUnique({ where: { id } });
    if (!plan) {
      throw new NotFoundError('There are no such XTRA coaches.');
    }
    await bookingLifecycle.expireOverdue();
    await prisma.extraCoachPlan.update({
      where: { id },
      data: { removedAt: now() },
    });

    const coaches = await prisma.coach.findMany({
      where: {
        planId: id,
        removedAt: null,
        trip: { departureAt: { gt: now() } },
      },
    });
    let removedCoaches = 0;
    let keptCoaches = 0;
    for (const coach of coaches) {
      const reservation = await prisma.seatReservation.findFirst({
        where: { coachId: coach.id },
      });
      if (reservation) {
        keptCoaches = keptCoaches + 1;
      } else {
        await prisma.coach.update({
          where: { id: coach.id },
          data: { removedAt: now() },
        });
        removedCoaches = removedCoaches + 1;
        events.emit('seats.changed', { tripId: coach.tripId });
      }
    }

    return { removedCoaches, keptCoaches };
  }

  // All plans that are not over.
  async function list() {
    const plans = await prisma.extraCoachPlan.findMany({
      where: { lastDate: { gte: toServiceDate(now()) } },
      orderBy: [{ firstDate: 'asc' }, { id: 'asc' }],
      include: { train: true },
    });

    const result = [];
    for (const plan of plans) {
      const coaches = await prisma.coach.findMany({
        where: {
          planId: plan.id,
          removedAt: null,
          trip: { departureAt: { gt: now() } },
        },
        include: { trip: true },
        orderBy: [{ trip: { serviceDate: 'asc' } }, { position: 'asc' }],
      });
      // A removed plan stays in the list only while a day still has a coach.
      if (plan.removedAt !== null && coaches.length === 0) {
        continue;
      }

      const codes = [];
      const busyDates = [];
      for (const coach of coaches) {
        if (!codes.includes(coach.code)) {
          codes.push(coach.code);
        }
        const date = coach.trip.serviceDate.toISOString().slice(0, 10);
        const reservation = await prisma.seatReservation.findFirst({
          where: { coachId: coach.id },
        });
        if (reservation && !busyDates.includes(date)) {
          busyDates.push(date);
        }
      }

      result.push({
        id: plan.id,
        train: { number: plan.train.number, nameEn: plan.train.nameEn },
        class: plan.classCode,
        coachCount: plan.coachCount,
        firstDate: plan.firstDate.toISOString().slice(0, 10),
        lastDate: plan.lastDate.toISOString().slice(0, 10),
        isRemoved: plan.removedAt !== null,
        codes,
        busyDates,
      });
    }

    return result;
  }

  return { add, list, remove };
}

module.exports = { createExtraCoachService };
