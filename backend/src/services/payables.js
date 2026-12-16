const {
  PAYMENT_CLOSE_MINUTES,
  PAYMENT_EXTRA_MINUTES,
} = require('../config/business');
const { ConflictError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const paymentRepository = require('../repositories/payment.repository');
const upgradeRepository = require('../repositories/upgrade.repository');

const MINUTE_MS = 60_000;

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * MINUTE_MS);

/** The payment page closes before the seats are free again (BR-09). */
const getClosingTime = (expiresAt) =>
  addMinutes(expiresAt, -PAYMENT_CLOSE_MINUTES);

const writeTrain = ({ nameEn, number }) => `${nameEn} (${number})`;

/**
 * What a payment is for. upgradeId = null: for the ticket.
 *
 * @typedef {{ bookingId: number, upgradeId: number | null }} Target
 */

/**
 * The two things that a user can pay for: a ticket, and the change to a seat.
 *
 * WHY (Strategy pattern): the way of the money is the same for both, and difficult:
 * second clicks, lost messages, late money. It exists only once, in
 * payment.service.js. Only these small steps are different.
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./bookingLifecycle.service').createBookingLifecycle>} needs.bookingLifecycle
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {() => Date} needs.now
 */
function createPayables({ prisma, bookingLifecycle, seatUpgradeService, now }) {
  /** @throws {ConflictError} when the payment page would already be closed */
  function checkTime(expiresAt, advice) {
    if (getClosingTime(expiresAt) <= now()) {
      throw new ConflictError(
        'TOO_LATE_TO_PAY',
        `There is not enough time left for a payment. ${advice}`,
      );
    }
  }

  const ticket = {
    /** Locks what the user wants to pay for, and works with it. */
    withOwn: (userId, { bookingId }, work) =>
      bookingLifecycle.withOwnHold(userId, bookingId, (tx, booking) =>
        work(tx, { booking }),
      ),

    getPrice: (tx, { booking }) => paymentRepository.sumPrice(tx, booking.id),

    /**
     * The payment starts. Only the first start adds time (BR-09). With 2 more
     * minutes after every failed try, someone could keep a seat forever.
     *
     * @returns {Promise<Date>} when the hold ends now
     */
    async begin(tx, { booking }) {
      const changes = {};
      if (booking.paymentStartedAt) {
        checkTime(booking.expiresAt, 'Please choose your seats again.');
      } else {
        changes.paymentStartedAt = now();
        // Added to the old end, not to "now": waiting before the click gives
        // nobody more time.
        changes.expiresAt = addMinutes(
          booking.expiresAt,
          PAYMENT_EXTRA_MINUTES,
        );
      }
      await bookingLifecycle.transition(
        tx,
        booking,
        'PENDING_PAYMENT',
        changes,
      );

      return changes.expiresAt ?? booking.expiresAt;
    },

    getPage: (bookingId) => `/bookings/${bookingId}`,

    writeName: ({ trip, _count }) =>
      `Train ticket: ${writeTrain(trip.train)}, tickets: ${_count.seats}`,

    lock: async (tx, { bookingId }) => ({
      booking: await bookingRepository.lockBooking(tx, bookingId),
    }),

    /** The user can try again. After the end, the job ends the booking. */
    async letTryAgain(tx, { booking }) {
      if (booking.status === 'PENDING_PAYMENT' && booking.expiresAt > now()) {
        await bookingLifecycle.transition(tx, booking, 'HELD');
      }
    },

    /** Why this cannot take money any more, or undefined. */
    getRefundReason({ booking: { status, pnr } }, { isCancelled, isRemoved }) {
      // It was paid before, also when the ticket is cancelled now.
      if (pnr) {
        return 'SECOND_PAYMENT';
      }
      if (isCancelled) {
        return 'CANCELLED_BY_RAILWAY';
      }
      if (status === 'CANCELLED') {
        return 'RELEASED';
      }
      // The organizer removes a day only after the time of this booking was over.
      return isRemoved ? 'LATE_PAYMENT_NO_SEAT' : undefined;
    },

    /** @throws {SeatsGoneError} when the time was over, and the seats are gone */
    async confirm(tx, { booking }) {
      let { status } = booking;
      if (status === 'HELD') {
        // The payment service said "failed" first, and "paid" later.
        await bookingLifecycle.transition(tx, booking, 'PENDING_PAYMENT');
        status = 'PENDING_PAYMENT';
      }
      await bookingLifecycle.transition(
        tx,
        { ...booking, status },
        'CONFIRMED',
      );
    },

    /** The emails are saved in the transaction, and there is no SMS. */
    async afterPaid() {},
  };

  const upgrade = {
    withOwn: (userId, { bookingId }, work) =>
      prisma.$transaction((tx) =>
        seatUpgradeService.withOwnHold(tx, userId, bookingId, (item) =>
          work(tx, item),
        ),
      ),

    getPrice: async (tx, item) => item.upgrade.pricePaisa,

    /** No extra time: on the train, other people are waiting for the seat. */
    async begin(tx, item) {
      const { expiresAt } = item.upgrade;
      checkTime(expiresAt, 'Your standing ticket is still valid.');

      return expiresAt;
    },

    getPage: (bookingId) => `/bookings/${bookingId}/upgrade`,

    writeName: ({ trip }) => `Change to a seat: ${writeTrain(trip.train)}`,

    lock: async (tx, { bookingId, upgradeId }) => ({
      booking: await bookingRepository.lockBooking(tx, bookingId),
      upgrade: await upgradeRepository.findById(tx, upgradeId),
    }),

    /** The seat is still held, so there is nothing to change. */
    async letTryAgain() {},

    getRefundReason: (item) =>
      ({ DONE: 'SECOND_PAYMENT', RELEASED: 'RELEASED' })[item.upgrade.status],

    confirm: seatUpgradeService.confirm,

    afterPaid: seatUpgradeService.sendDoneSms,
  };

  return {
    /** @param {Target} target */
    of: ({ upgradeId }) => (upgradeId ? upgrade : ticket),
  };
}

module.exports = { createPayables, getClosingTime };
