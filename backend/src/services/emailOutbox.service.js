const { EMAIL_RETRY_MINUTES, UPGRADE } = require('../config/business');
const {
  describeBooking,
  formatPlaceLabel,
} = require('../domain/bookingDetails');
const { getFeedbackPhase } = require('../domain/feedback');
const {
  cancelledEmail,
  feedbackEmail,
  refundPaidEmail,
  ticketEmail,
  tripCancelledEmail,
  upgradeDoneEmail,
  upgradeOfferEmail,
} = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');

const MINUTE_MS = 60_000;

/** The rest waits for the next minute. */
const MAX_EMAILS_PER_RUN = 50;

/** Error texts can be very long. */
const MAX_ERROR_LENGTH = 300;

const getRefunds = ({ payments }) =>
  payments.flatMap(({ refund }) => refund ?? []);

/** Also the ones for a change to a seat that came too late (BR-22). */
const getAllRefunds = ({ payments, upgrades }) =>
  [{ payments }, ...upgrades].flatMap(getRefunds);

/**
 * Creates the service that sends the saved emails (R11, AD-13).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/emailSender').createEmailSender>} needs.emailSender
 * @param {ReturnType<import('./seatUpgrade.service').createSeatUpgradeService>} needs.seatUpgradeService
 * @param {string} needs.websiteUrl for the links in the emails
 * @param {() => Date} needs.now
 */
function createEmailOutboxService({
  prisma,
  emailSender,
  seatUpgradeService,
  websiteUrl,
  now,
}) {
  /** Email type -> subject and text. */
  const WRITERS = {
    PURCHASE_CONFIRMATION: (booking) =>
      ticketEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        pnr: booking.pnr,
        ticketUrl: `${websiteUrl}/bookings/${booking.id}/ticket`,
      }),
    FEEDBACK_REQUEST: (booking) =>
      feedbackEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        feedbackUrl: `${websiteUrl}/bookings/${booking.id}/feedback`,
      }),
    TICKET_CANCELLED: (booking) =>
      cancelledEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        refund: getRefunds(booking).find(
          ({ reason }) => reason === 'CANCELLED_BY_USER',
        ),
        bookingUrl: `${websiteUrl}/bookings/${booking.id}`,
      }),
    TRIP_CANCELLED: (booking) =>
      tripCancelledEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        refundPaisa: getRefunds(booking).find(
          ({ reason }) => reason === 'CANCELLED_BY_RAILWAY',
        ).amountPaisa,
        reason: booking.trip.cancelReason,
        bookingUrl: `${websiteUrl}/bookings/${booking.id}`,
      }),
    REFUND_PAID: (booking) =>
      refundPaidEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        // Nearly always one. Two, when somebody paid twice and then cancelled.
        amountPaisa: getAllRefunds(booking)
          .filter(({ status }) => status === 'PAID')
          .reduce((total, { amountPaisa }) => total + amountPaisa, 0),
        bookingUrl: `${websiteUrl}/bookings/${booking.id}`,
      }),
    UPGRADE_OFFER: (booking, seat) =>
      upgradeOfferEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        seat: formatPlaceLabel(
          { ...seat, coach: { code: seat.coachCode } },
          booking.classCode,
        ),
        pricePaisa: UPGRADE.PRICE_PAISA,
        upgradeUrl: `${websiteUrl}/bookings/${booking.id}/upgrade`,
      }),
    UPGRADE_DONE: (booking) =>
      upgradeDoneEmail({
        ...describeBooking(booking),
        name: booking.user.name,
        pnr: booking.pnr,
        ticketUrl: `${websiteUrl}/bookings/${booking.id}/ticket`,
      }),
  };

  /**
   * WHY only now: an email can wait for days, or for a mail server. The ticket can
   * be cancelled in between, or the passenger has already rated the journey.
   */
  function isStillNeeded(type, booking, seat) {
    if (type === 'UPGRADE_OFFER') {
      return seat !== null;
    }
    if (type === 'PURCHASE_CONFIRMATION') {
      return booking.status === 'CONFIRMED';
    }
    return (
      type !== 'FEEDBACK_REQUEST' || getFeedbackPhase(booking, now()) === 'OPEN'
    );
  }

  // After the last try there is no next one, but the row needs a time.
  const getNextTry = (attempts) =>
    new Date(
      now().getTime() +
        (EMAIL_RETRY_MINUTES[attempts - 1] ?? EMAIL_RETRY_MINUTES.at(-1)) *
          MINUTE_MS,
    );

  /** @param {import('@prisma/client').EmailOutbox} email */
  async function send({ id, type, toEmail, bookingId, attempts }) {
    const isLastTry = attempts > EMAIL_RETRY_MINUTES.length;
    try {
      const booking = await bookingRepository.findById(prisma, bookingId);
      // The seat that is free now. It may be another one than a minute ago.
      const seat =
        type === 'UPGRADE_OFFER' && booking.isStanding
          ? await seatUpgradeService.findSeatFor(booking)
          : null;
      if (!isStillNeeded(type, booking, seat)) {
        await emailOutboxRepository.updateEmail(prisma, id, {
          status: 'CANCELLED',
        });
        return;
      }
      await emailSender.send({
        userId: booking.user.id,
        to: toEmail,
        ...WRITERS[type](booking, seat),
        willRetry: !isLastTry,
      });
    } catch (error) {
      // Without the address: logs must not have personal data.
      console.error(
        `Email ${id} could not be sent, try ${attempts}.`,
        isLastTry ? 'We stop now.' : 'We try again later.',
        error.code ?? error.name,
      );
      await emailOutboxRepository.updateEmail(prisma, id, {
        lastError: error.message.slice(0, MAX_ERROR_LENGTH),
        ...(isLastTry && { status: 'FAILED' }),
      });
      return;
    }
    await emailOutboxRepository.updateEmail(prisma, id, {
      status: 'SENT',
      sentAt: now(),
      lastError: null,
    });
  }

  /** Sends all emails whose time has come. A job calls it every minute. */
  async function sendDue() {
    for (let i = 0; i < MAX_EMAILS_PER_RUN; i += 1) {
      const email = await emailOutboxRepository.takeDueEmail(
        prisma,
        now(),
        getNextTry,
      );
      if (!email) {
        return;
      }
      await send(email);
    }
  }

  return { sendDue };
}

module.exports = { createEmailOutboxService };
