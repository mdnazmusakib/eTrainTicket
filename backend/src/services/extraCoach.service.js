const { MAX_EXTRA_COACHES } = require('../config/business');
const { getCoachClass } = require('../domain/coachClasses');
const { buildExtraCoaches, listDates } = require('../domain/extraCoaches');
const { runsAsNightTrain } = require('../domain/nightTrain');
const {
  runsOnDate,
  toDayText,
  toServiceDate,
} = require('../domain/serviceDate');
const {
  ConflictError,
  NotFoundError,
  ValidationError,
} = require('../lib/errors');
const extraCoachRepository = require('../repositories/extraCoach.repository');
const trainRepository = require('../repositories/train.repository');
const tripRepository = require('../repositories/trip.repository');

// WHY longer than Prisma's 2 and 5 seconds: the job that creates trips may have
// the lock of the train for some seconds.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

const unique = (items) => [...new Set(items)];

/**
 * How many XTRA coaches a train has on one day. A day without a trip has only
 * plans. A day with a trip may have more than its plans: coaches with passengers
 * stay after the plan has ended.
 */
function countExtraCoaches(date, trip, plans) {
  if (trip) {
    return trip.coaches.filter(({ planId }) => planId !== null).length;
  }
  return plans
    .filter(({ firstDate, lastDate }) => firstDate <= date && date <= lastDate)
    .reduce((sum, { coachCount }) => sum + coachCount, 0);
}

/**
 * Creates the service with which the organizer adds coaches to a train for a
 * period (R25.1, BR-40).
 *
 * WHY a saved plan, and not only coaches: the period may have days whose trips do
 * not exist yet. The job that creates them reads the plans.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {() => Date} needs.now
 */
function createExtraCoachService({ prisma, bookingLifecycle, events, now }) {
  /** Open seat pages of these trips load again. */
  function tellSeatPages(tripIds) {
    for (const tripId of unique(tripIds)) {
      events.emit('seats.changed', { tripId });
    }
  }

  /** @throws {ValidationError} when this train cannot have such a coach */
  function checkTrain(train, classCode) {
    if (!train) {
      throw new ValidationError({ trainNumber: 'is not a train' });
    }
    if (train.isSpecial) {
      throw new ValidationError({
        trainNumber:
          'is a holiday train. For more seats, create a second holiday train',
      });
    }
    if (getCoachClass(classCode).hasBerths && !runsAsNightTrain(train)) {
      throw new ValidationError({
        class: 'has berths, and these are only for night trains',
      });
    }
  }

  /**
   * @throws {ValidationError} when the train does not run in the period
   * @throws {ConflictError} when one day already has too many XTRA coaches
   */
  function checkDays({ train, trips, plans, coachCount, firstDate, lastDate }) {
    const dates = listDates(firstDate, lastDate).filter((date) =>
      runsOnDate(train.offDay, date),
    );
    if (dates.length === 0) {
      throw new ValidationError({
        lastDate: 'this train does not run on these days',
      });
    }

    const tripByDay = new Map(
      trips.map((trip) => [toDayText(trip.serviceDate), trip]),
    );
    for (const date of dates) {
      const day = toDayText(date);
      const count = countExtraCoaches(date, tripByDay.get(day), plans);
      if (count + coachCount > MAX_EXTRA_COACHES) {
        throw new ConflictError(
          'TOO_MANY_EXTRA_COACHES',
          `A train can have at most ${MAX_EXTRA_COACHES} XTRA coaches on one day. On ${day}, it already has ${count}.`,
        );
      }
    }
  }

  /**
   * Adds XTRA coaches to a train on every day of a period.
   *
   * @param {{ trainNumber: number, classCode: string, coachCount: number, firstDate: Date, lastDate: Date }} input checked by extraCoachSchema
   * @throws {ValidationError | ConflictError}
   */
  async function add(input) {
    const { trainNumber, classCode, coachCount, firstDate, lastDate } = input;
    if (firstDate < toServiceDate(now())) {
      throw new ValidationError({ firstDate: 'must not be in the past' });
    }

    const tripIds = await prisma.$transaction(async (tx) => {
      // First the lock, then the counting. Without it, two organizers could both
      // count 2, and both add 3.
      const train = await trainRepository.lockTrain(tx, {
        number: trainNumber,
      });
      checkTrain(train, classCode);

      const search = { trainId: train.id, firstDate, lastDate };
      const trips = await extraCoachRepository.findTripsInPeriod(tx, search);
      const plans = await extraCoachRepository.findPlans(tx, search);
      // Only the first day can be too late: no day is in the past.
      if (trips.some(({ departureAt }) => departureAt <= now())) {
        throw new ConflictError(
          'TRIP_HAS_LEFT',
          'The train of the first day has already left its first station.',
        );
      }
      checkDays({ ...input, train, trips, plans });

      const plan = await extraCoachRepository.insertPlan(tx, {
        ...search,
        classCode,
        coachCount,
        createdAt: now(),
      });
      const running = trips.filter(({ cancelledAt }) => cancelledAt === null);
      await tripRepository.insertCoaches(
        tx,
        running.flatMap(({ id, coaches }) =>
          buildExtraCoaches(plan, coaches).map((coach) => ({
            ...coach,
            tripId: id,
          })),
        ),
      );

      return running.map(({ id }) => id);
    }, TRANSACTION_OPTIONS);

    tellSeatPages(tripIds);
  }

  /**
   * Ends a plan, and removes its coaches from every day on which nobody has a
   * seat in them. The other days keep them. The same call later removes what has
   * become empty.
   *
   * @param {number} id
   * @returns {Promise<{ removedCoaches: number, keptCoaches: number }>}
   * @throws {NotFoundError}
   */
  async function remove(id) {
    // Holds that are over must not keep a coach. The job comes once a minute.
    await bookingLifecycle.expireOverdue();

    const { coaches, removed } = await prisma.$transaction(async (tx) => {
      const plan = await extraCoachRepository.findPlan(tx, id);
      if (!plan) {
        throw new NotFoundError('There are no such XTRA coaches.');
      }
      // The job must not create a trip with these coaches at this moment.
      await trainRepository.lockTrain(tx, { id: plan.trainId });
      await extraCoachRepository.endPlan(tx, id, now());

      // Two steps: first wait for the buyers, and then look who has a seat.
      const locked = await extraCoachRepository.lockPlanCoaches(tx, id, now());
      return {
        coaches: locked,
        removed: await extraCoachRepository.removeEmptyCoaches(
          tx,
          locked.map((coach) => coach.id),
          now(),
        ),
      };
    }, TRANSACTION_OPTIONS);

    tellSeatPages(removed.map(({ tripId }) => tripId));
    return {
      removedCoaches: removed.length,
      keptCoaches: coaches.length - removed.length,
    };
  }

  /**
   * The XTRA coaches that the organizer still needs to see.
   *
   * @returns {Promise<{
   *   id: number,
   *   train: { number: number, nameEn: string },
   *   class: string,
   *   coachCount: number,
   *   firstDate: string,
   *   lastDate: string,
   *   isRemoved: boolean,
   *   codes: string[],
   *   busyDates: string[],
   * }[]>} isRemoved = only days with passengers still have them. codes is empty until the first trip exists.
   */
  async function list() {
    const plans = await extraCoachRepository.findCurrentPlans(prisma, {
      today: toServiceDate(now()),
      now: now(),
    });

    return plans.map((plan) => ({
      id: plan.id,
      train: plan.train,
      class: plan.classCode,
      coachCount: plan.coachCount,
      firstDate: toDayText(plan.firstDate),
      lastDate: toDayText(plan.lastDate),
      isRemoved: plan.removedAt !== null,
      codes: unique(plan.coaches.map(({ code }) => code)),
      busyDates: unique(
        plan.coaches
          .filter(({ reservations }) => reservations.length > 0)
          .map(({ trip }) => toDayText(trip.serviceDate)),
      ),
    }));
  }

  return { add, list, remove };
}

module.exports = { createExtraCoachService };
