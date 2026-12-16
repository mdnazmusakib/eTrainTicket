const { PAYMENT_CLOSE_MINUTES, UPGRADE } = require('../config/business');
const {
  describeBooking,
  formatPlaceLabel,
  getPassenger,
} = require('../domain/bookingDetails');
const { getSegments } = require('../domain/journey');
const {
  canGetSeat,
  getTrainPosition,
  isOnTrain,
} = require('../domain/trainPosition');
const {
  ConflictError,
  NotFoundError,
  SeatsGoneError,
} = require('../lib/errors');
const { upgradeDoneSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const standingRepository = require('../repositories/standing.repository');
const tripRepository = require('../repositories/trip.repository');
const upgradeRepository = require('../repositories/upgrade.repository');
const { logger } = require('../lib/logger');

const MINUTE_MS = 60_000;

/**
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {import('@prisma/client').SeatUpgrade} SeatUpgrade
 * @typedef {import('./bookingLifecycle.service').LockedBooking} LockedBooking
 */

/**
 * Creates the service that changes a standing ticket to a seat, while the train is
 * running (R8.5, R8.6, R1.12, BR-22).
 *
 * The locks always come in the same order: booking, trip, coaches, standing places.
 * The sale of tickets uses the same order, so nobody waits forever.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../events/eventBus').createEventBus>} needs.events
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {() => Date} needs.now
 */
function createSeatUpgradeService({ prisma, events, smsSender, now }) {
  const isHeld = (upgrade) =>
    upgrade?.status === 'HELD' && upgrade.expiresAt > now();

  /** How long a passenger must wait after a hold without a payment. */
  function getWaitMs(upgrade) {
    if (!['HELD', 'EXPIRED', 'RELEASED'].includes(upgrade?.status)) {
      return 0;
    }
    const endedAt = upgrade.endedAt ?? upgrade.expiresAt;

    return Math.max(0, endedAt - now() + UPGRADE.WAIT_MINUTES * MINUTE_MS);
  }

  /**
   * Reads a booking after the lock, and makes sure that it can get a seat now.
   *
   * @param {Tx} tx
   * @param {number} bookingId
   * @param {(booking: LockedBooking) => boolean} isAllowed
   * @returns {Promise<{ booking: LockedBooking, ticket: object, seatsFrom: number }>} ticket = its only one. seatsFrom = the passenger can have a seat from this stop on
   * @throws {NotFoundError | ConflictError}
   */
  async function lockStanding(tx, bookingId, isAllowed) {
    const booking = await bookingRepository.lockBooking(tx, bookingId);
    if (!booking || !isAllowed(booking) || booking.status !== 'CONFIRMED') {
      throw new NotFoundError('There is no such standing ticket.');
    }
    if (!booking.isStanding) {
      throw new ConflictError('HAS_SEAT', 'This ticket already has a seat.');
    }
    const { isCancelled } = await tripRepository.lockTrip(tx, booking.tripId);
    const { trip, seats } = await bookingRepository.findSeatsAndTrip(
      tx,
      bookingId,
    );
    const position = getTrainPosition(trip, now());
    if (isCancelled || !canGetSeat(booking, position)) {
      throw new ConflictError(
        'NOT_ON_TRAIN',
        'This is only possible while the train is running, and not on the last part of the journey.',
      );
    }

    return { booking, ticket: seats[0], seatsFrom: position.seatsFrom };
  }

  /** The same rows as for a normal seat, so nobody can buy it any more (R8.3). */
  function reserve(tx, { toStopIndex }, ticketId, upgrade) {
    const { coachId, seatNumber, fromStopIndex } = upgrade;

    return bookingRepository.insertReservations(
      tx,
      [{ id: ticketId, coachId, seatNumber }],
      getSegments({ fromIndex: fromStopIndex, toIndex: toStopIndex }),
    );
  }

  /**
   * Finds a free seat and holds it.
   *
   * WHY all coaches are locked: of two passengers who want the last seat, the second
   * one waits here, and then sees that it is gone.
   *
   * @param {Tx} tx
   * @param {{ booking: LockedBooking, ticket: object, seatsFrom: number }} passenger see lockStanding
   * @param {{ coachId: number, seatNumber: number }} [wanted] without it, the system chooses
   * @returns {Promise<SeatUpgrade>}
   * @throws {ConflictError} when it is not free up to the destination
   */
  async function takeSeat(tx, { booking, ticket, seatsFrom }, wanted) {
    const { id, tripId, toStopIndex } = booking;
    await bookingRepository.lockCoaches(
      tx,
      await upgradeRepository.findCoachIds(tx, tripId),
    );
    const free = await upgradeRepository.findFreeSeats(tx, {
      tripId,
      fromIndex: seatsFrom,
      toIndex: toStopIndex,
      ownCoachId: ticket.coachId,
    });
    const seat = wanted
      ? free.find(
          ({ coachId, seatNumber }) =>
            coachId === wanted.coachId && seatNumber === wanted.seatNumber,
        )
      : free[0];
    if (!seat) {
      throw new ConflictError(
        'NO_FREE_SEAT',
        wanted
          ? 'This seat is not free any more. Please choose another one.'
          : 'No seat is free up to the last station of this ticket right now.',
      );
    }

    const createdAt = now();
    const upgrade = await upgradeRepository.insertUpgrade(tx, {
      bookingId: id,
      coachId: seat.coachId,
      seatNumber: seat.seatNumber,
      fromStopIndex: seatsFrom,
      status: 'HELD',
      pricePaisa: UPGRADE.PRICE_PAISA,
      createdAt,
      expiresAt: new Date(
        createdAt.getTime() + UPGRADE.HOLD_MINUTES * MINUTE_MS,
      ),
    });
    await reserve(tx, booking, ticket.id, upgrade);

    return upgrade;
  }

  /**
   * The 50 taka are here: the ticket gets its seat, and the standing place is free
   * for somebody else.
   *
   * @param {Tx} tx
   * @param {LockedBooking} booking
   * @param {SeatUpgrade} upgrade its seat is already reserved
   * @param {number} [doneById] the TTE who took the cash
   */
  async function finish(tx, booking, upgrade, doneById) {
    const { id, toStopIndex, user } = booking;
    const { fromStopIndex } = upgrade;
    // Before the ticket changes: the place is in the old coach.
    await standingRepository.returnPlace(tx, {
      id,
      fromStopIndex,
      toStopIndex,
    });
    await upgradeRepository.giveSeat(tx, id, upgrade);
    await upgradeRepository.updateUpgrade(tx, upgrade.id, {
      status: 'DONE',
      endedAt: now(),
      fromStopIndex,
      doneById,
    });
    // A customer of the counter has no email address.
    if (user) {
      await emailOutboxRepository.insertEmails(tx, [
        {
          bookingId: id,
          type: 'UPGRADE_DONE',
          toEmail: user.email,
          sendAfter: now(),
        },
      ]);
    }
  }

  /**
   * The money has come after the time was over. The passenger gets the same seat,
   * when it is still free up to the destination (BR-15).
   *
   * @returns {Promise<SeatUpgrade>}
   * @throws {SeatsGoneError}
   */
  async function takeSeatAgain(tx, { booking, ticket, upgrade, seatsFrom }) {
    const newest = await upgradeRepository.findNewest(tx, booking.id);
    if (newest.id !== upgrade.id) {
      throw new SeatsGoneError('The passenger has tried it again since then.');
    }
    await bookingRepository.lockCoaches(tx, [upgrade.coachId]);
    const taken = await bookingRepository.findTakenSeats(
      tx,
      [upgrade],
      getSegments({ fromIndex: seatsFrom, toIndex: booking.toStopIndex }),
    );
    if (taken.length > 0) {
      throw new SeatsGoneError('Somebody else has the seat.');
    }
    const again = { ...upgrade, fromStopIndex: seatsFrom };
    await reserve(tx, booking, ticket.id, again);

    return again;
  }

  /**
   * An online payment has arrived.
   *
   * @param {Tx} tx
   * @param {{ booking: LockedBooking, upgrade: SeatUpgrade }} item both read after the lock
   * @throws {SeatsGoneError} then the money goes back, and the standing ticket stays
   */
  async function confirm(tx, { booking, upgrade }) {
    const { trip, seats } = await bookingRepository.findSeatsAndTrip(
      tx,
      booking.id,
    );
    const position = getTrainPosition(trip, now());
    const isReserved = upgrade.status === 'HELD';
    if (
      booking.status !== 'CONFIRMED' ||
      !booking.isStanding ||
      !(isReserved ? isOnTrain : canGetSeat)(booking, position)
    ) {
      throw new SeatsGoneError('The passenger does not stand there any more.');
    }
    const reserved = isReserved
      ? upgrade
      : await takeSeatAgain(tx, {
          booking,
          ticket: seats[0],
          upgrade,
          seatsFrom: position.seatsFrom,
        });
    await finish(tx, booking, reserved);
  }

  /**
   * The SMS after the change. Call it after the transaction: a problem with one SMS
   * must not take the seat back.
   *
   * @param {number} bookingId
   */
  async function sendDoneSms(bookingId) {
    try {
      const booking = await bookingRepository.findById(prisma, bookingId);
      await smsSender.send({
        userId: booking.user?.id ?? null,
        phone: getPassenger(booking).phone,
        text: upgradeDoneSms(describeBooking(booking)),
      });
    } catch (error) {
      logger.error(`SMS for booking ${bookingId} was not sent:`, error);
    }
  }

  /** The seat of a hold is free again. The ticket is still a standing ticket. */
  async function giveUp(tx, { id, bookingId }, status, endedAt) {
    await upgradeRepository.updateUpgrade(tx, id, { status, endedAt });
    // A standing ticket has no other reservations than this seat.
    await bookingRepository.deleteReservations(tx, bookingId);
  }

  async function tellOthers(bookingId) {
    const { tripId } = await bookingRepository.findTripId(prisma, bookingId);
    events.emit('seats.changed', { tripId });
  }

  /**
   * Ends the holds whose time is over. A job calls it every minute.
   *
   * @param {number} [tripId] without it, of all trips
   */
  async function expireOverdue(tripId) {
    const overdue = await upgradeRepository.findOverdue(prisma, now(), tripId);

    for (const { id, bookingId } of overdue) {
      try {
        await prisma.$transaction(async (tx) => {
          await bookingRepository.lockBooking(tx, bookingId);
          // Asked again after the lock: the payment may have arrived.
          const upgrade = await upgradeRepository.findById(tx, id);
          if (upgrade.status === 'HELD') {
            await giveUp(tx, upgrade, 'EXPIRED', upgrade.expiresAt);
          }
        });
        await tellOthers(bookingId);
      } catch (error) {
        // One problem must not stop the others.
        logger.error(`Seat change ${id} could not be ended:`, error);
      }
    }
  }

  /** Holds that are over must not stop this passenger now (BR-37). */
  async function expireOnTripOf(bookingId) {
    const booking = await bookingRepository.findTripId(prisma, bookingId);
    if (booking) {
      await expireOverdue(booking.tripId);
    }
  }

  /**
   * "Take this seat": keeps it for 5 minutes, until the payment. A second click
   * keeps the same seat.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @throws {NotFoundError | ConflictError}
   */
  async function hold(userId, bookingId) {
    await expireOnTripOf(bookingId);
    await prisma.$transaction(async (tx) => {
      const passenger = await lockStanding(
        tx,
        bookingId,
        (booking) => booking.userId === userId,
      );
      const newest = await upgradeRepository.findNewest(tx, bookingId);
      if (isHeld(newest)) {
        return;
      }
      const waitMs = getWaitMs(newest);
      if (waitMs > 0) {
        const minutes = Math.ceil(waitMs / MINUTE_MS);
        throw new ConflictError(
          'MUST_WAIT',
          `You did not pay for the last seat. You can take a seat again in ${minutes} minute${minutes === 1 ? '' : 's'}, or ask the TTE.`,
        );
      }
      await takeSeat(tx, passenger);
    });

    await tellOthers(bookingId);
  }

  /**
   * Locks the booking of this user, and works with the seat that is held for it.
   *
   * @template T
   * @param {Tx} tx
   * @param {number} userId
   * @param {number} bookingId
   * @param {(item: { booking: LockedBooking, upgrade: SeatUpgrade }) => Promise<T>} work
   * @returns {Promise<T>}
   * @throws {NotFoundError | ConflictError}
   */
  async function withOwnHold(tx, userId, bookingId, work) {
    const booking = await bookingRepository.lockBooking(tx, bookingId);
    if (booking?.userId !== userId) {
      throw new NotFoundError('There is no such booking.');
    }
    const upgrade = await upgradeRepository.findNewest(tx, bookingId);
    if (!isHeld(upgrade)) {
      throw new ConflictError(
        'HOLD_OVER',
        'This seat is not held for you any more. Your standing ticket is still valid.',
      );
    }

    return work({ booking, upgrade });
  }

  /**
   * The passenger does not want the seat any more.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @throws {NotFoundError | ConflictError} when no seat is held
   */
  async function release(userId, bookingId) {
    await prisma.$transaction((tx) =>
      withOwnHold(tx, userId, bookingId, ({ upgrade }) =>
        giveUp(tx, upgrade, 'RELEASED', now()),
      ),
    );
    await tellOthers(bookingId);
  }

  /**
   * The TTE changes the ticket on the train, and takes the 50 taka (R1.12).
   *
   * @param {{ tripId: number, bookingId: number, staffId: number, seat: { coachId: number, seatNumber: number } }} sale seat = the choice of the TTE
   * @param {(tx: Tx, upgrade: SeatUpgrade) => Promise<unknown>} saveCash in the same transaction
   * @throws {NotFoundError | ConflictError}
   */
  async function sellOnBoard({ tripId, bookingId, staffId, seat }, saveCash) {
    await expireOverdue(tripId);
    await prisma.$transaction(async (tx) => {
      const passenger = await lockStanding(
        tx,
        bookingId,
        (booking) => booking.tripId === tripId,
      );
      if (isHeld(await upgradeRepository.findNewest(tx, bookingId))) {
        throw new ConflictError(
          'PAYING_ONLINE',
          'This passenger is paying for a seat online right now. Please do not take the money.',
        );
      }
      const upgrade = await takeSeat(tx, passenger, seat);
      await saveCash(tx, upgrade);
      await finish(tx, passenger.booking, upgrade, staffId);
    });

    events.emit('seats.changed', { tripId });
    await sendDoneSms(bookingId);
  }

  /**
   * The seats that this passenger can get now. Only to show them: the choice is
   * checked again after the locks.
   *
   * @param {object} booking with the details of the booking repository
   */
  async function findSeatsFor(booking) {
    const { trip, toStopIndex, seats } = booking;
    const position = getTrainPosition(trip, now());
    if (!canGetSeat(booking, position)) {
      return [];
    }

    return upgradeRepository.findFreeSeats(prisma, {
      tripId: trip.id,
      fromIndex: position.seatsFrom,
      toIndex: toStopIndex,
      ownCoachId: seats[0].coachId,
    });
  }

  /** What the passenger can do now, for the page. */
  function getState(booking, newest, seat, position) {
    if (newest?.status === 'DONE') {
      return 'DONE';
    }
    if (isHeld(newest)) {
      return 'HELD';
    }
    // The time is over, but the money may still come.
    if (newest?.payments.at(-1)?.status === 'PENDING') {
      return 'CHECKING';
    }
    if (booking.trip.cancelledAt || position.current >= booking.toStopIndex) {
      return 'OVER';
    }
    if (!isOnTrain(booking, position)) {
      return 'NOT_STARTED';
    }
    if (!canGetSeat(booking, position)) {
      return 'LAST_PART';
    }
    if (!seat) {
      return 'NO_SEAT';
    }

    return getWaitMs(newest) > 0 ? 'WAIT' : 'OPEN';
  }

  /**
   * The page of the passenger.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @throws {NotFoundError} also for a ticket that was never a standing ticket
   */
  async function getOffer(userId, bookingId) {
    await expireOnTripOf(bookingId);
    const booking = await bookingRepository.findBooking(
      prisma,
      userId,
      bookingId,
    );
    const newest = booking?.upgrades.at(-1);
    const isTaken = newest?.status === 'DONE' || isHeld(newest);
    if (
      booking?.status !== 'CONFIRMED' ||
      !(booking.isStanding || newest?.status === 'DONE')
    ) {
      throw new NotFoundError('There is no such standing ticket.');
    }

    const { train, from, to, departureAt, arrivalAt, seats } =
      describeBooking(booking);
    const { trip, classCode } = booking;
    const position = getTrainPosition(trip, now());
    const [free] = isTaken ? [] : await findSeatsFor(booking);
    const seat = isTaken
      ? newest
      : free && { ...free, coach: { code: free.coachCode } };

    const state = getState(booking, newest, seat, position);
    const remainingMs = state === 'HELD' ? newest.expiresAt - now() : 0;
    const seatFrom = isTaken ? newest.fromStopIndex : position.seatsFrom;

    return {
      bookingId,
      state,
      train,
      class: classCode,
      from: from.code,
      to: to.code,
      departureAt,
      arrivalAt,
      place: seats[0].label,
      seat: seat ? formatPlaceLabel(seat, classCode) : null,
      // From this station on, the passenger has the seat.
      seatFrom: trip.train.stops[seatFrom].station.code,
      pricePaisa: UPGRADE.PRICE_PAISA,
      remainingMs,
      // The last minute is for the confirmation (BR-09).
      payRemainingMs: Math.max(
        0,
        remainingMs - PAYMENT_CLOSE_MINUTES * MINUTE_MS,
      ),
      waitMs: state === 'WAIT' ? getWaitMs(newest) : 0,
      payment: newest?.payments.at(-1)?.status ?? null,
      paymentProvider: newest?.payments.at(-1)?.provider ?? null,
      refunds: booking.upgrades.flatMap(({ payments }) =>
        payments.flatMap(({ refund }) => refund ?? []),
      ),
    };
  }

  return {
    confirm,
    expireOverdue,
    findSeatsFor,
    getOffer,
    hold,
    release,
    sellOnBoard,
    sendDoneSms,
    withOwnHold,
  };
}

module.exports = { createSeatUpgradeService };
