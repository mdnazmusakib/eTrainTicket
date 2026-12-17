// BEGINNER VERSION. It is only for learning, and the app does not use it.
//
// It has the 3 steps that change something: take a seat, give it back, and pay the
// TTE. It is easy to read, and correct while only one person clicks. But:
// 1. Two people ask "which seat is free?" at the same moment. Both get the answer
//    "KA-1". Only the key of the database stops the second one, with an ugly error.
// 2. It has no transaction. When the server stops in the middle, a seat is taken,
//    but nobody has it.
// 3. Online and cash at the same moment: both start, and one of them breaks.
const { UPGRADE } = require("../../../../backend/src/config/business");
const {
  ConflictError,
  NotFoundError,
} = require("../../../../backend/src/lib/errors");
const {
  canGetSeat,
  getTrainPosition,
} = require("../../../../backend/src/domain/trainPosition");
const upgradeRepository = require("../../../../backend/src/repositories/upgrade.repository");

const MINUTE_MS = 60_000;

function createBeginnerSeatUpgrade({ prisma, now }) {
  /** Finds the ticket, and checks if the passenger is on the train now. */
  async function findStandingBooking(where) {
    const booking = await prisma.booking.findFirst({
      where: { ...where, status: "CONFIRMED" },
      include: {
        trip: {
          include: {
            train: { include: { stops: { orderBy: { stopIndex: "asc" } } } },
          },
        },
        seats: true,
        user: true,
      },
    });
    if (!booking) {
      throw new NotFoundError("There is no such standing ticket.");
    }
    if (!booking.isStanding) {
      throw new ConflictError("HAS_SEAT", "This ticket already has a seat.");
    }
    if (!canGetSeat(booking, getTrainPosition(booking.trip, now()))) {
      throw new ConflictError(
        "NOT_ON_TRAIN",
        "The passenger is not on it now.",
      );
    }

    return booking;
  }

  /** Step 1: look. Step 2: take. In between, somebody else can be faster. */
  async function takeSeat(booking, wanted) {
    const position = getTrainPosition(booking.trip, now()).seatsFrom;
    const ticket = booking.seats[0];
    const free = await upgradeRepository.findFreeSeats(prisma, {
      tripId: booking.tripId,
      fromIndex: position,
      toIndex: booking.toStopIndex,
      ownCoachId: ticket.coachId,
    });
    const seat = wanted
      ? free.find(
          ({ coachId, seatNumber }) =>
            coachId === wanted.coachId && seatNumber === wanted.seatNumber,
        )
      : free[0];
    if (!seat) {
      throw new ConflictError("NO_FREE_SEAT", "No seat is free right now.");
    }

    const upgrade = await prisma.seatUpgrade.create({
      data: {
        bookingId: booking.id,
        coachId: seat.coachId,
        seatNumber: seat.seatNumber,
        fromStopIndex: position,
        status: "HELD",
        pricePaisa: UPGRADE.PRICE_PAISA,
        createdAt: now(),
        expiresAt: new Date(now().getTime() + UPGRADE.HOLD_MINUTES * MINUTE_MS),
      },
    });
    // One row for each part of the route, like for a normal seat.
    for (let segment = position; segment < booking.toStopIndex; segment += 1) {
      await prisma.seatReservation.create({
        data: {
          coachId: seat.coachId,
          seatNumber: seat.seatNumber,
          segmentIndex: segment,
          bookingSeatId: ticket.id,
        },
      });
    }

    return upgrade;
  }

  function findHold(bookingId) {
    return prisma.seatUpgrade.findFirst({
      where: { bookingId, status: "HELD", expiresAt: { gt: now() } },
    });
  }

  /** The passenger clicks "Take this seat". */
  async function hold(userId, bookingId) {
    const booking = await findStandingBooking({ id: bookingId, userId });
    if (await findHold(bookingId)) {
      return;
    }
    await takeSeat(booking);
  }

  /** The passenger does not want it any more. */
  async function release(userId, bookingId) {
    const upgrade = await findHold(bookingId);
    if (!upgrade) {
      throw new ConflictError("HOLD_OVER", "This seat is not held any more.");
    }
    await prisma.seatUpgrade.update({
      where: { id: upgrade.id },
      data: { status: "RELEASED", endedAt: now() },
    });
    await prisma.seatReservation.deleteMany({
      where: { bookingSeat: { bookingId } },
    });
  }

  /** The passenger pays the TTE. */
  async function sellOnBoard({ tripId, bookingId, staffId, seat }, saveCash) {
    const booking = await findStandingBooking({ id: bookingId, tripId });
    if (await findHold(bookingId)) {
      throw new ConflictError("PAYING_ONLINE", "They are paying online.");
    }
    const oldCoachId = booking.seats[0].coachId;
    const upgrade = await takeSeat(booking, seat);
    await saveCash(prisma, upgrade);

    // The standing place is free again for the rest of the route.
    await prisma.standingCount.updateMany({
      where: {
        coachId: oldCoachId,
        segmentIndex: { gte: upgrade.fromStopIndex, lt: booking.toStopIndex },
      },
      data: { used: { decrement: 1 } },
    });
    await upgradeRepository.giveSeat(prisma, bookingId, upgrade);
    await prisma.seatUpgrade.update({
      where: { id: upgrade.id },
      data: { status: "DONE", endedAt: now(), doneById: staffId },
    });
  }

  return { hold, release, sellOnBoard };
}

module.exports = { createBeginnerSeatUpgrade };
