const { randomUUID } = require('node:crypto');

const { UPGRADE } = require('../config/business');
const {
  describeBooking,
  describePassenger,
  formatPlaceLabel,
  getPassenger,
} = require('../domain/bookingDetails');
const { isHold } = require('../domain/bookingStateMachine');
const { toPersonKey } = require('../domain/nid');
const { formatSeatLabel } = require('../domain/seatLayouts');
const { addDays, toMoment, toServiceDate } = require('../domain/serviceDate');
const {
  canGetSeat,
  getTrainPosition,
  isOnTrain,
} = require('../domain/trainPosition');
const { ConflictError, NotFoundError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const tripRepository = require('../repositories/trip.repository');
const upgradeRepository = require('../repositories/upgrade.repository');
const { findRunningTrips } = require('./runningTrips');

/**
 * Creates the service for the pages of the TTE, the person who checks the tickets on
 * the train (R1.10, R1.11, R1.12, BR-07).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {() => Date} needs.now
 */
function createTteService({ prisma, seatUpgradeService, now }) {
  const getPosition = (trip) => getTrainPosition(trip, now());

  function describeTrain(trip) {
    const { id, train, departureAt } = trip;
    const { stops, ...names } = train;
    const { phase, current, next, isAtStop, changesAt, seatsFrom } =
      getPosition(trip);
    const codeOf = (index) => stops[index]?.station.code ?? null;

    return {
      id,
      train: names,
      departureAt,
      from: codeOf(0),
      to: codeOf(stops.length - 1),
      position: {
        phase,
        current: codeOf(current),
        next: codeOf(next),
        isAtStop,
        changesAt,
        seatsFrom: codeOf(seatsFrom),
      },
    };
  }

  /** The trains that run now, by the timetable. */
  async function listTrips() {
    return (await findRunningTrips(prisma, now())).map(describeTrain);
  }

  /** @throws {NotFoundError} also for a cancelled train: nobody is on it */
  async function findTrip(tripId) {
    const trip = await tripRepository.findTripWithCoaches(prisma, tripId);
    if (!trip || trip.cancelledAt) {
      throw new NotFoundError('There is no such train.');
    }

    return trip;
  }

  /**
   * For everything with names of passengers. WHY the server checks it, when the list
   * has only running trains: anybody can write another trip number into the address.
   *
   * @throws {ConflictError} before the start and after the end
   */
  async function findRunningTrip(tripId) {
    const trip = await findTrip(tripId);
    if (getPosition(trip).phase !== 'RUNNING') {
      throw new ConflictError(
        'TRAIN_NOT_RUNNING',
        'You can see the passengers only while the train is running.',
      );
    }

    return trip;
  }

  /** A ticket for the TTE. NID and phone are hidden, like everywhere (DB5). */
  function describeTicket(booking) {
    const { from, to, seats, isStanding } = describeBooking(booking);
    const newest = booking.upgrades.at(-1);
    const position = getPosition(booking.trip);
    const isValid = booking.status === 'CONFIRMED';

    return {
      bookingId: booking.id,
      passenger: describePassenger(getPassenger(booking)),
      places: seats.map(({ label }) => label),
      from: from.code,
      to: to.code,
      isValid,
      // The ticket is real, but maybe for another part of the route.
      isOnTrain: isOnTrain(booking, position),
      canGetSeat: isValid && isStanding && canGetSeat(booking, position),
      // Then the TTE must not take money.
      isPaying: newest?.status === 'HELD' && newest.expiresAt > now(),
    };
  }

  /**
   * One train: where it is, its coaches, and who stands.
   *
   * @param {number} tripId
   * @throws {NotFoundError}
   */
  async function getTrip(tripId) {
    const trip = await findTrip(tripId);
    const { phase, current } = getPosition(trip);
    const standing =
      phase === 'RUNNING'
        ? await bookingRepository.findStandingTickets(prisma, tripId, current)
        : [];

    return {
      ...describeTrain(trip),
      coaches: trip.coaches.map(({ id, code, classCode, isExtra }) => ({
        id,
        code,
        class: classCode,
        isExtra,
      })),
      standing: standing.map(describeTicket),
      upgradePaisa: UPGRADE.PRICE_PAISA,
    };
  }

  /**
   * The seats of one coach: who sits there now, and which ones are free from the next
   * stop on (R1.10).
   *
   * @param {number} tripId
   * @param {number} coachId
   * @throws {NotFoundError}
   */
  async function getCoach(tripId, coachId) {
    const trip = await findRunningTrip(tripId);
    const coach = trip.coaches.find(({ id }) => id === coachId);
    if (!coach) {
      throw new NotFoundError('This train has no such coach.');
    }
    const { stops } = trip.train;
    const codeOf = (index) => stops[index].station.code;
    const { current: position, seatsFrom } = getPosition(trip);
    const findFrom = async (stopIndex) =>
      new Map(
        (
          await bookingRepository.findNextReservations(
            prisma,
            coachId,
            stopIndex,
          )
        ).map((reservation) => [reservation.seatNumber, reservation]),
      );
    const nowBySeat = await findFrom(position);
    const laterBySeat = await findFrom(seatsFrom);

    /** From where to where the TTE can give this seat to somebody, or null. */
    function getFreePart(later) {
      const isFree = later?.segmentIndex !== seatsFrom;

      return isFree && seatsFrom < stops.length - 1
        ? {
            from: codeOf(seatsFrom),
            until: later ? codeOf(later.segmentIndex) : null,
          }
        : null;
    }

    function describeSeat(seatNumber) {
      const atNow = nowBySeat.get(seatNumber);
      const sitting = atNow?.segmentIndex === position ? atNow : null;
      const later = laterBySeat.get(seatNumber);
      const taken = sitting ?? (later?.segmentIndex === seatsFrom && later);
      const booking = taken ? taken.bookingSeat.booking : null;
      const seat = {
        seatNumber,
        label: formatSeatLabel(coach.code, coach.classCode, seatNumber),
        state: 'EMPTY',
        free: getFreePart(later),
      };
      // Also the seat that a standing passenger is paying for at this moment.
      if (booking && (isHold(booking.status) || booking.isStanding)) {
        return { ...seat, state: 'IN_PROGRESS' };
      }
      if (!sitting) {
        return seat;
      }

      return {
        ...seat,
        state: 'TAKEN',
        passenger: describePassenger(getPassenger(booking)),
        from: codeOf(booking.fromStopIndex),
        to: codeOf(booking.toStopIndex),
      };
    }

    return {
      id: coach.id,
      code: coach.code,
      class: coach.classCode,
      seats: Array.from({ length: coach.seatCount }, (_, index) =>
        describeSeat(index + 1),
      ),
    };
  }

  /**
   * Looks for the tickets of a passenger on this train (R1.11): by the PNR of the
   * ticket, or by the NID of the ID card.
   *
   * @param {number} tripId
   * @param {{ pnr: string } | { nid: string }} search
   * @returns {Promise<object[]>} with an NID, maybe more than one
   * @throws {NotFoundError}
   */
  async function findTickets(tripId, { pnr, nid }) {
    await findRunningTrip(tripId);
    let found;
    if (pnr) {
      const booking = await bookingRepository.findByPnr(prisma, pnr);
      found = booking?.trip.id === tripId ? [booking] : [];
    } else {
      found = await bookingRepository.findTicketsByNid(
        prisma,
        tripId,
        toPersonKey(nid),
      );
      // A 13-digit number can also end with the 10 digits of another person.
      found = found.filter(
        (booking) =>
          toPersonKey(getPassenger(booking).nid) === toPersonKey(nid),
      );
    }
    if (found.length === 0) {
      throw new NotFoundError('This train has no ticket for this number.');
    }

    return found.map(describeTicket);
  }

  /**
   * The seats that the TTE can give to this standing passenger now (R1.12).
   *
   * @param {number} tripId
   * @param {number} bookingId
   * @returns {Promise<{ coachId: number, seatNumber: number, label: string }[]>} own coach first
   * @throws {NotFoundError}
   */
  async function listFreeSeats(tripId, bookingId) {
    const booking = await bookingRepository.findById(prisma, bookingId);
    if (booking?.trip.id !== tripId || !booking.isStanding) {
      throw new NotFoundError('There is no such standing ticket.');
    }
    const seats = await seatUpgradeService.findSeatsFor(booking);

    return seats.map(({ coachId, coachCode, seatNumber }) => ({
      coachId,
      seatNumber,
      label: formatPlaceLabel(
        { coach: { code: coachCode }, seatNumber },
        booking.classCode,
      ),
    }));
  }

  /**
   * The TTE takes 50 taka in cash, and the passenger gets a seat (R1.12).
   *
   * @param {number} staffId
   * @param {number} tripId
   * @param {{ bookingId: number, coachId: number, seatNumber: number }} sale
   * @returns {Promise<{ seat: string, pricePaisa: number }>}
   * @throws {NotFoundError | ConflictError}
   */
  async function sellUpgrade(staffId, tripId, { bookingId, ...seat }) {
    await seatUpgradeService.sellOnBoard(
      { tripId, bookingId, staffId, seat },
      (tx, upgrade) => {
        // Our own number. No payment company knows it.
        const receipt = randomUUID();
        return paymentRepository.insertPayment(tx, {
          bookingId,
          upgradeId: upgrade.id,
          provider: 'CASH',
          status: 'PAID',
          idempotencyKey: receipt,
          tranId: receipt,
          valId: receipt,
          amountPaisa: upgrade.pricePaisa,
          createdAt: now(),
          finishedAt: now(),
        });
      },
    );
    const booking = await bookingRepository.findById(prisma, bookingId);

    return {
      seat: describeBooking(booking).seats[0].label,
      pricePaisa: UPGRADE.PRICE_PAISA,
    };
  }

  /**
   * The cash that this TTE has taken today.
   *
   * @param {number} staffId
   */
  async function listCash(staffId) {
    const today = toServiceDate(now());
    const upgrades = await upgradeRepository.findDoneBy(prisma, staffId, {
      from: toMoment(today, 0),
      until: toMoment(addDays(today, 1), 0),
    });

    return {
      upgrades: upgrades.map((upgrade) => ({
        id: upgrade.id,
        train: upgrade.booking.trip.train,
        seat: formatPlaceLabel(upgrade, UPGRADE.CLASS_CODE),
        pricePaisa: upgrade.pricePaisa,
        paidAt: upgrade.endedAt,
      })),
      cashPaisa: upgrades.reduce(
        (total, { pricePaisa }) => total + pricePaisa,
        0,
      ),
    };
  }

  return {
    findTickets,
    getCoach,
    getTrip,
    listCash,
    listFreeSeats,
    listTrips,
    sellUpgrade,
  };
}

module.exports = { createTteService };
