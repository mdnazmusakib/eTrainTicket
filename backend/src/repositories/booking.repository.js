const { Prisma } = require('@prisma/client');

const {
  HOLD_STATUSES,
  SEAT_STATUSES,
} = require('../domain/bookingStateMachine');
const { TRIP_WITH_STOPS } = require('./trip.repository');

/**
 * @typedef {import('@prisma/client').PrismaClient | import('@prisma/client').Prisma.TransactionClient} Db
 * @typedef {import('@prisma/client').Prisma.TransactionClient} Tx
 * @typedef {{ coachId: number, seatNumber: number }} Seat
 */

const PAYMENTS = {
  orderBy: { id: 'asc' },
  select: {
    status: true,
    provider: true,
    refund: {
      select: {
        reason: true,
        status: true,
        amountPaisa: true,
        deductionPaisa: true,
        paidAt: true,
      },
    },
  },
};

/** Everything that describeBooking and the page of a booking need. */
const DETAILS = {
  id: true,
  channel: true,
  customerName: true,
  customerNid: true,
  customerPhone: true,
  soldById: true,
  purchaseDate: true,
  createdAt: true,
  status: true,
  classCode: true,
  isExtra: true,
  isStanding: true,
  fromStopIndex: true,
  toStopIndex: true,
  expiresAt: true,
  paymentStartedAt: true,
  arrivalAt: true,
  pnr: true,
  user: { select: { id: true, name: true, nid: true, phone: true } },
  trip: { select: TRIP_WITH_STOPS },
  seats: {
    orderBy: { id: 'asc' },
    select: {
      coachId: true,
      seatNumber: true,
      basePaisa: true,
      serviceChargePaisa: true,
      coach: { select: { code: true } },
    },
  },
  // Not the texts: only the admin may read them.
  feedback: { select: { stars: true } },
  // For the ticket. The ones for a change to a seat are in "upgrades".
  payments: { where: { upgradeId: null }, ...PAYMENTS },
  upgrades: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      status: true,
      coachId: true,
      seatNumber: true,
      fromStopIndex: true,
      pricePaisa: true,
      expiresAt: true,
      endedAt: true,
      coach: { select: { code: true } },
      payments: PAYMENTS,
    },
  },
};

/**
 * Lets only one hold of this user run at a time. The others wait here.
 *
 * WHY: two holds on different trains share no seat and no coach. Without this
 * lock, they could not see each other.
 *
 * @param {Tx} tx must be a transaction, because the lock ends with it
 * @param {number} userId
 * @returns {Promise<string>} the NID of the user
 */
async function lockUser(tx, userId) {
  const [{ nid }] = await tx.$queryRaw`
    SELECT nid FROM "User" WHERE id = ${userId} FOR UPDATE`;

  return nid;
}

/**
 * Lets only one hold at a time work with these coaches.
 *
 * WHY "ORDER BY": two users may choose the same two coaches in another order.
 * If each one locked its first coach and then waited for the second one, they
 * would wait for each other forever (a deadlock).
 *
 * @param {Tx} tx
 * @param {number[]} coachIds
 * @returns {Promise<boolean>} false when the organizer has removed one of them.
 *   After true, nobody can remove them until the end of the transaction.
 */
async function lockCoaches(tx, coachIds) {
  const coaches = await tx.$queryRaw`
    SELECT id FROM "Coach"
    WHERE id = ANY(${coachIds}) AND "removedAt" IS NULL
    ORDER BY id FOR UPDATE`;

  return coaches.length === new Set(coachIds).size;
}

/**
 * Locks a booking, and reads it after the lock. So nobody can change it between
 * the reading and the end of the transaction.
 *
 * @param {Tx} tx
 * @param {number} id
 */
async function lockBooking(tx, id) {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;

  return tx.booking.findUnique({
    where: { id },
    include: {
      user: { select: { nid: true, email: true, phone: true } },
      _count: { select: { seats: true } },
    },
  });
}

/**
 * Finds which of these seats are taken on a part of the journey.
 *
 * @param {Db} db
 * @param {Seat[]} seats
 * @param {number[]} segments
 * @returns {Promise<Seat[]>}
 */
function findTakenSeats(db, seats, segments) {
  return db.seatReservation.findMany({
    where: {
      OR: seats.map(({ coachId, seatNumber }) => ({ coachId, seatNumber })),
      segmentIndex: { in: segments },
    },
    select: { coachId: true, seatNumber: true },
  });
}

/**
 * @param {Db} db
 * @param {{ userId: number, tripId: number, now: Date }} search
 * @returns {Promise<boolean>} true when the user is holding seats on another trip
 */
async function hasHoldOnOtherTrip(db, { userId, tripId, now }) {
  const hold = await db.booking.findFirst({
    where: {
      userId,
      tripId: { not: tripId },
      status: { in: HOLD_STATUSES },
      expiresAt: { gt: now },
    },
    select: { id: true },
  });

  return hold !== null;
}

/**
 * Saves a booking, its tickets, and one row for each seat and part of the route.
 * A standing ticket has no seat, so it has no such rows.
 *
 * @param {Tx} tx
 * @param {object} booking the columns of the booking
 * @param {({ coachId: number, seatNumber: number | null, basePaisa: number, serviceChargePaisa: number })[]} seats
 * @param {number[]} segments
 * @returns {Promise<number>} the id of the booking
 */
async function insertBooking(tx, booking, seats, segments) {
  const { id, seats: savedSeats } = await tx.booking.create({
    data: { ...booking, seats: { create: seats } },
    select: {
      id: true,
      seats: { select: { id: true, coachId: true, seatNumber: true } },
    },
  });
  if (!booking.isStanding) {
    await insertReservations(tx, savedSeats, segments);
  }

  return id;
}

/**
 * One row for each seat and part of the route.
 *
 * @param {Tx} tx
 * @param {(Seat & { id: number })[]} seats rows of BookingSeat
 * @param {number[]} segments
 */
function insertReservations(tx, seats, segments) {
  return tx.seatReservation.createMany({
    data: seats.flatMap(({ id: bookingSeatId, coachId, seatNumber }) =>
      segments.map((segmentIndex) => ({
        bookingSeatId,
        coachId,
        seatNumber,
        segmentIndex,
      })),
    ),
  });
}

/**
 * @param {Tx} tx
 * @param {number} id
 */
function findSeatsAndTrip(tx, id) {
  return tx.booking.findUnique({
    where: { id },
    select: {
      seats: { select: { id: true, coachId: true, seatNumber: true } },
      trip: { select: TRIP_WITH_STOPS },
    },
  });
}

/** @param {Db} db @param {number} id */
function findTripId(db, id) {
  return db.booking.findUnique({ where: { id }, select: { tripId: true } });
}

/**
 * Finds what decides about the waiting time of a user on one trip (BR-32).
 *
 * @param {Db} db
 * @param {{ userId: number, tripId: number }} search
 * @returns {Promise<import('../domain/holdWait').OldBooking[]>}
 */
function findOldBookings(db, { userId, tripId }) {
  return db.booking.findMany({
    where: { userId, tripId, status: { notIn: HOLD_STATUSES } },
    select: {
      status: true,
      createdAt: true,
      endedAt: true,
      payments: { select: { status: true, finishedAt: true } },
    },
  });
}

/**
 * Makes the seats of a booking free. The tickets stay for the history.
 *
 * @param {Tx} tx
 * @param {number} bookingId
 */
function deleteReservations(tx, bookingId) {
  return tx.seatReservation.deleteMany({
    where: { bookingSeat: { bookingId } },
  });
}

/**
 * @param {Tx} tx
 * @param {number} id
 * @param {{ status: string, endedAt: Date | null, pnr?: string, expiresAt?: Date, paymentStartedAt?: Date }} data
 */
function updateBooking(tx, id, data) {
  return tx.booking.update({ where: { id }, data, select: { id: true } });
}

/**
 * Finds unpaid bookings whose time is over.
 *
 * @param {Db} db
 * @param {Date} now
 * @param {{ tripId?: number, userId?: number }} [only] of this trip or of this user; without it, all. Also { user: { nid } }
 * @returns {Promise<number[]>} ids, the oldest first
 */
async function findOverdueIds(db, now, only) {
  const bookings = await db.booking.findMany({
    where: {
      status: { in: HOLD_STATUSES },
      expiresAt: { lte: now },
      // One condition for each given value. WHY not { tripId, userId } directly:
      // for Prisma, "undefined" means "no condition".
      ...(only && {
        OR: Object.entries(only).map(([column, value]) => ({
          [column]: value,
        })),
      }),
    },
    orderBy: { expiresAt: 'asc' },
    select: { id: true },
  });

  return bookings.map(({ id }) => id);
}

/**
 * WHY the user is part of the question: the booking of another user is simply
 * not found, so nobody can learn which numbers exist.
 *
 * @param {Db} db
 * @param {number} userId
 * @param {number} id
 */
function findBooking(db, userId, id) {
  return db.booking.findFirst({ where: { id, userId }, select: DETAILS });
}

/**
 * A ticket that this staff member has sold at the counter.
 *
 * @param {Db} db
 * @param {number} soldById
 * @param {number} id
 */
function findSale(db, soldById, id) {
  return db.booking.findFirst({ where: { id, soldById }, select: DETAILS });
}

/**
 * What this staff member has sold on one day, the newest first. Cancelled tickets
 * too: the cash came in on this day.
 *
 * @param {Db} db
 * @param {number} soldById
 * @param {Date} purchaseDate
 */
function findSales(db, soldById, purchaseDate) {
  return db.booking.findMany({
    where: { soldById, purchaseDate },
    orderBy: { id: 'desc' },
    select: DETAILS,
  });
}

/**
 * The tickets of passengers who stand on this train, for the TTE.
 *
 * @param {Db} db
 * @param {number} tripId
 * @param {number} stopIndex where the train is
 */
function findStandingTickets(db, tripId, stopIndex) {
  return db.booking.findMany({
    where: {
      tripId,
      isStanding: true,
      status: 'CONFIRMED',
      fromStopIndex: { lte: stopIndex },
      toStopIndex: { gt: stopIndex },
    },
    orderBy: { id: 'asc' },
    select: DETAILS,
  });
}

/**
 * The paid tickets of a person for one train. The last 13 digits are the same for
 * an old NID with and without the year of birth.
 *
 * @param {Db} db
 * @param {number} tripId
 * @param {string} personKey see domain/nid.js
 */
function findTicketsByNid(db, tripId, personKey) {
  const nid = { endsWith: personKey };

  return db.booking.findMany({
    where: {
      tripId,
      status: 'CONFIRMED',
      OR: [{ user: { nid } }, { customerNid: nid }],
    },
    orderBy: { id: 'asc' },
    select: DETAILS,
  });
}

/**
 * Who has the seats of one coach on one part of the route, and until when the other
 * seats are free.
 *
 * @param {Db} db
 * @param {number} coachId
 * @param {number} segmentIndex
 * @returns {Promise<{ seatNumber: number, segmentIndex: number, bookingSeat: { booking: object } }[]>}
 *   for each seat only its next part, the earliest one
 */
function findNextReservations(db, coachId, segmentIndex) {
  return db.seatReservation.findMany({
    where: { coachId, segmentIndex: { gte: segmentIndex } },
    orderBy: [{ seatNumber: 'asc' }, { segmentIndex: 'asc' }],
    distinct: ['seatNumber'],
    select: {
      seatNumber: true,
      segmentIndex: true,
      bookingSeat: {
        select: {
          booking: {
            select: {
              status: true,
              isStanding: true,
              fromStopIndex: true,
              toStopIndex: true,
              customerName: true,
              customerNid: true,
              customerPhone: true,
              user: { select: { name: true, nid: true, phone: true } },
            },
          },
        },
      },
    },
  });
}

/** Only for our own work, for example an email. A page must use findBooking. */
function findById(db, id) {
  return db.booking.findUnique({ where: { id }, select: DETAILS });
}

/** @param {Db} db @param {string} pnr */
function findByPnr(db, pnr) {
  return db.booking.findUnique({ where: { pnr }, select: DETAILS });
}

/**
 * Finds what is not finished: holds, and holds that ended while we are still
 * asking the payment company.
 *
 * @param {Db} db
 * @param {number} userId
 */
function findOpenBookings(db, userId) {
  return db.booking.findMany({
    where: {
      userId,
      OR: [
        { status: { in: HOLD_STATUSES } },
        { status: 'EXPIRED', payments: { some: { status: 'PENDING' } } },
      ],
    },
    orderBy: { id: 'asc' },
    select: DETAILS,
  });
}

/**
 * Finds the paid journeys that are not over, the next train first.
 *
 * WHY no limit: tickets are sold only some days ahead, and at most 4 per day, so
 * the list is always short.
 *
 * @param {Db} db
 * @param {number} userId
 * @param {Date} now
 */
function findUpcomingBookings(db, userId, now) {
  return db.booking.findMany({
    where: { userId, status: 'CONFIRMED', arrivalAt: { gt: now } },
    orderBy: [{ arrivalAt: 'asc' }, { id: 'asc' }],
    select: DETAILS,
  });
}

/**
 * Finds journeys that are over, and bookings whose money goes back. The newest
 * first. Released holds without money are not here.
 *
 * WHY "after this booking" and not "page 2": when a journey ends between two
 * clicks, all rows move by one, and page 2 would show a row again.
 *
 * @param {Db} db
 * @param {number} userId
 * @param {{ now: Date, limit: number, after?: { id: number, arrivalAt: Date } }} search
 */
function findPastBookings(db, userId, { now, limit, after }) {
  return db.booking.findMany({
    where: {
      userId,
      OR: [
        { status: 'CONFIRMED', arrivalAt: { lte: now } },
        {
          status: { in: ['EXPIRED', 'CANCELLED'] },
          payments: { some: { refund: { isNot: null } } },
        },
      ],
      ...(after && {
        AND: {
          OR: [
            { arrivalAt: { lt: after.arrivalAt } },
            { arrivalAt: after.arrivalAt, id: { lt: after.id } },
          ],
        },
      }),
    },
    orderBy: [{ arrivalAt: 'desc' }, { id: 'desc' }],
    take: limit,
    select: DETAILS,
  });
}

/**
 * Finds the taken seats of some coaches on a part of the route, with the status
 * of their bookings.
 *
 * @param {Db} db
 * @param {number[]} coachIds
 * @param {number[]} segments
 * @returns {Promise<(Seat & { status: string, userId: number })[]>} one row for each seat and part
 */
async function findReservations(db, coachIds, segments) {
  const rows = await db.seatReservation.findMany({
    where: { coachId: { in: coachIds }, segmentIndex: { in: segments } },
    select: {
      coachId: true,
      seatNumber: true,
      bookingSeat: {
        select: { booking: { select: { status: true, userId: true } } },
      },
    },
  });

  return rows.map(({ bookingSeat, ...seat }) => ({
    ...seat,
    ...bookingSeat.booking,
  }));
}

/**
 * Counts the taken seats for many journeys with one query. A seat counts when it
 * is taken on at least one part of the journey.
 *
 * WHY raw SQL: every trip has its own part of the route, and Prisma cannot count
 * different seats.
 *
 * @param {Db} db
 * @param {{ tripId: number, fromIndex: number, toIndex: number }[]} journeys
 * @param {Date} now holds that are over do not count
 * @returns {Promise<{ tripId: number, classCode: string, isExtra: boolean, taken: number }[]>} only classes with taken seats
 */
function countTakenSeats(db, journeys, now) {
  const column = (name) =>
    Prisma.sql`${journeys.map((journey) => journey[name])}::int[]`;

  return db.$queryRaw`
    SELECT coach."tripId", coach."classCode"::text,
           coach."planId" IS NOT NULL AS "isExtra",
           COUNT(DISTINCT (taken."coachId", taken."seatNumber"))::int AS taken
    FROM unnest(${column('tripId')}, ${column('fromIndex')}, ${column('toIndex')})
           AS journey("tripId", "fromIndex", "toIndex")
    JOIN "Coach" coach ON coach."tripId" = journey."tripId"
    JOIN "SeatReservation" taken
      ON taken."coachId" = coach.id
      AND taken."segmentIndex" >= journey."fromIndex"
      AND taken."segmentIndex" < journey."toIndex"
    JOIN "BookingSeat" seat ON seat.id = taken."bookingSeatId"
    JOIN "Booking" booking ON booking.id = seat."bookingId"
    WHERE booking.status = 'CONFIRMED' OR booking."expiresAt" > ${now}
    GROUP BY coach."tripId", coach."classCode", coach."planId" IS NOT NULL`;
}

/**
 * Finds the bookings that still have seats on a trip that the railway has
 * cancelled, the oldest first.
 *
 * @param {Db} db
 * @param {{ tripId?: number, limit?: number }} [only] without it, of all trips
 * @returns {Promise<number[]>}
 */
async function findIdsOnCancelledTrips(db, { tripId, limit } = {}) {
  const bookings = await db.booking.findMany({
    where: {
      // For Prisma, undefined means "no condition".
      tripId,
      status: { in: SEAT_STATUSES },
      trip: { cancelledAt: { not: null } },
    },
    orderBy: { id: 'asc' },
    take: limit,
    select: { id: true },
  });

  return bookings.map(({ id }) => id);
}

/**
 * Who loses something when a trip is cancelled.
 *
 * @param {Db} db
 * @param {number} tripId
 * @param {Date} now holds that are over do not count
 * @returns {Promise<{ paidBookings: number, paidSeats: number, paidPaisa: number, holds: number }>}
 */
async function countForTrip(db, tripId, now) {
  const paid = { tripId, status: 'CONFIRMED' };
  const [paidBookings, paidSeats, money, holds] = await Promise.all([
    db.booking.count({ where: paid }),
    db.bookingSeat.count({ where: { booking: paid } }),
    db.payment.aggregate({
      where: { status: 'PAID', booking: paid },
      _sum: { amountPaisa: true },
    }),
    db.booking.count({
      where: { tripId, status: { in: HOLD_STATUSES }, expiresAt: { gt: now } },
    }),
  ]);

  return {
    paidBookings,
    paidSeats,
    paidPaisa: money._sum.amountPaisa ?? 0,
    holds,
  };
}

module.exports = {
  DETAILS,
  countForTrip,
  countTakenSeats,
  deleteReservations,
  findBooking,
  findById,
  findByPnr,
  findIdsOnCancelledTrips,
  findNextReservations,
  findOldBookings,
  findOpenBookings,
  findOverdueIds,
  findPastBookings,
  findReservations,
  findSale,
  findSales,
  findSeatsAndTrip,
  findStandingTickets,
  findTakenSeats,
  findTicketsByNid,
  findTripId,
  findUpcomingBookings,
  hasHoldOnOtherTrip,
  insertBooking,
  insertReservations,
  lockBooking,
  lockCoaches,
  lockUser,
  updateBooking,
};
