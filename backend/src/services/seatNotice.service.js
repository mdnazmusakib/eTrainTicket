const { describeBooking, getPassenger } = require('../domain/bookingDetails');
const { canGetSeat, getTrainPosition } = require('../domain/trainPosition');
const { seatFreeSms } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');
const seatNoticeRepository = require('../repositories/seatNotice.repository');
const upgradeRepository = require('../repositories/upgrade.repository');
const { findRunningTrips } = require('./runningTrips');
const { logger } = require('../lib/logger');

/**
 * Creates the service that tells standing passengers about a free seat (BR-22, R8.6).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {ReturnType<import('../lib/smsSender').createSmsSender>} needs.smsSender
 * @param {() => Date} needs.now
 */
function createSeatNoticeService({
  prisma,
  seatUpgradeService,
  smsSender,
  now,
}) {
  /**
   * Saves that this passenger gets the message, and the email with it.
   *
   * WHY the booking is locked: the passenger may take a seat at this moment. Then no
   * message goes out any more.
   *
   * @returns {Promise<boolean>} true = this call sends the SMS. Of two calls at the same moment, only one gets true
   */
  function saveNotice(bookingId, stopIndex) {
    return prisma.$transaction(async (tx) => {
      const booking = await bookingRepository.lockBooking(tx, bookingId);
      const newest = await upgradeRepository.findNewest(tx, bookingId);
      if (
        booking.status !== 'CONFIRMED' ||
        !booking.isStanding ||
        newest?.status === 'HELD'
      ) {
        return false;
      }
      const createdAt = now();
      const isNew = await seatNoticeRepository.insertNotice(tx, {
        bookingId,
        stopIndex,
        createdAt,
      });
      // A customer of the counter has no email address.
      if (isNew && booking.user) {
        await emailOutboxRepository.insertEmails(tx, [
          {
            bookingId,
            type: 'SEAT_FREE',
            stopIndex,
            toEmail: booking.user.email,
            sendAfter: createdAt,
          },
        ]);
      }

      return isNew;
    });
  }

  async function tellPassenger(booking, stopIndex) {
    const seats = await seatUpgradeService.findSeatsFor(booking);
    if (seats.length === 0 || !(await saveNotice(booking.id, stopIndex))) {
      return;
    }
    await smsSender.send({
      userId: booking.user?.id ?? null,
      phone: getPassenger(booking).phone,
      text: seatFreeSms({
        ...describeBooking(booking),
        freeFrom: booking.trip.train.stops[stopIndex].station,
        hasAccount: Boolean(booking.user),
      }),
    });
  }

  async function tellTrain(trip) {
    const position = getTrainPosition(trip, now());
    // The message comes when the train has left a stop.
    if (position.isAtStop) {
      return;
    }
    const { current, seatsFrom } = position;
    const notified = await seatNoticeRepository.findNotified(prisma, trip.id);
    const standing = await bookingRepository.findStandingTickets(
      prisma,
      trip.id,
      current,
    );

    for (const booking of standing) {
      if (notified.has(booking.id) || !canGetSeat(booking, position)) {
        continue;
      }
      try {
        await tellPassenger(booking, seatsFrom);
      } catch (error) {
        // One problem must not stop the others.
        logger.error(
          `Free seat message for booking ${booking.id} failed:`,
          error,
        );
      }
    }
  }

  /**
   * Looks for free seats on all running trains. A job calls it every minute.
   *
   * WHY again and again between two stops: a seat can get free at any time. Who has
   * got the message is not asked again: it comes once for each journey.
   */
  async function tellStanding() {
    for (const trip of await findRunningTrips(prisma, now())) {
      await tellTrain(trip);
    }
  }

  return { tellStanding };
}

module.exports = { createSeatNoticeService };
