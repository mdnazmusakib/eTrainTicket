const { EMAIL_RETRY_MINUTES } = require('../config/business');
const { describeBooking } = require('../domain/bookingDetails');
const { getFeedbackPhase } = require('../domain/feedback');
const { feedbackEmail, ticketEmail } = require('../lib/messages');
const bookingRepository = require('../repositories/booking.repository');
const emailOutboxRepository = require('../repositories/emailOutbox.repository');

const MINUTE_MS = 60_000;

/** The rest waits for the next minute. */
const MAX_EMAILS_PER_RUN = 50;

/** Error texts can be very long. */
const MAX_ERROR_LENGTH = 300;

/**
 * Creates the service that sends the saved emails (R11, AD-13).
 *
 * @param {object} needs
 * @param {import('@prisma/client').PrismaClient} needs.prisma
 * @param {ReturnType<import('../lib/emailSender').createEmailSender>} needs.emailSender
 * @param {string} needs.websiteUrl for the links in the emails
 * @param {() => Date} needs.now
 */
function createEmailOutboxService({ prisma, emailSender, websiteUrl, now }) {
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
  };

  /**
   * WHY only now: this email waits for days. The ticket can be cancelled in
   * between, or the passenger has already rated the journey.
   */
  const isStillNeeded = (type, booking) =>
    type !== 'FEEDBACK_REQUEST' || getFeedbackPhase(booking, now()) === 'OPEN';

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
      if (!isStillNeeded(type, booking)) {
        await emailOutboxRepository.updateEmail(prisma, id, {
          status: 'CANCELLED',
        });
        return;
      }
      await emailSender.send({
        userId: booking.user.id,
        to: toEmail,
        ...WRITERS[type](booking),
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

  /**
   * The emails of this user that have not gone out yet, the next one first.
   *
   * @param {number} userId
   */
  async function listWaiting(userId) {
    const emails = await emailOutboxRepository.findWaiting(prisma, userId);

    return emails.map(({ id, type, toEmail, sendAfter, booking }) => ({
      id,
      toEmail,
      subject: WRITERS[type](booking).subject,
      sendAfter,
    }));
  }

  return { listWaiting, sendDue };
}

module.exports = { createEmailOutboxService };
