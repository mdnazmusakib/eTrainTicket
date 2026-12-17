const { FEEDBACK_PER_PAGE } = require('../config/business');
const { describeBooking } = require('../domain/bookingDetails');
const { getFeedbackPhase, toRating } = require('../domain/feedback');
const { ConflictError, NotFoundError } = require('../lib/errors');
const bookingRepository = require('../repositories/booking.repository');
const feedbackRepository = require('../repositories/feedback.repository');

const REFUSALS = {
  NONE: 'You can rate only a paid journey.',
  TOO_EARLY: 'You can rate this journey after the arrival.',
  DONE: 'You have already rated this journey.',
  CLOSED: 'The time to rate this journey is over.',
};

const refuse = (phase) =>
  new ConflictError(`FEEDBACK_${phase}`, REFUSALS[phase]);

/**
 * Creates the service for what passengers say after the journey, and for the
 * stars of the trains (R11.3, R11.5, BR-27).
 *
 * @param {{ prisma: import('@prisma/client').PrismaClient, now: () => Date }} needs
 */
function createFeedbackService({ prisma, now }) {
  /**
   * Saves the feedback of one booking. It is final.
   *
   * @param {number} userId
   * @param {number} bookingId
   * @param {{ stars?: number, review?: string, complaint?: string }} input checked by feedbackSchema
   * @throws {NotFoundError} when the user has no such booking
   * @throws {ConflictError} when it is not the time for it, or it was already sent
   */
  async function submit(userId, bookingId, input) {
    const booking = await bookingRepository.findBooking(
      prisma,
      userId,
      bookingId,
    );
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }
    const phase = getFeedbackPhase(booking, now());
    if (phase !== 'OPEN') {
      throw refuse(phase);
    }

    // Both or nothing: the stars of a train always fit to the saved feedback.
    await prisma.$transaction(async (tx) => {
      const isSaved = await feedbackRepository.insertFeedback(tx, {
        ...input,
        bookingId,
        createdAt: now(),
      });
      // Another tab was faster, after our check above.
      if (!isSaved) {
        throw refuse('DONE');
      }
      if (input.stars) {
        await feedbackRepository.addRating(tx, {
          tripId: booking.trip.id,
          stars: input.stars,
        });
      }
    });
  }

  /**
   * The stars of some trains, as everybody sees them (R11.5).
   *
   * WHY never from the cache: a new rating must be there at the next request
   * (R11.6). It is one small question, also for many trains.
   *
   * @param {number[]} trainNumbers
   * @returns {Promise<(trainNumber: number) => ReturnType<typeof toRating>>}
   */
  async function getRatings(trainNumbers) {
    const ratings = await feedbackRepository.findRatings(prisma, trainNumbers);

    return (trainNumber) => toRating(ratings.get(trainNumber));
  }

  function toFeedbackInfo({ booking, ...feedback }) {
    const { train, from, to, departureAt } = describeBooking(booking);

    return {
      ...feedback,
      train,
      from: from.nameEn,
      to: to.nameEn,
      departureAt,
      pnr: booking.pnr,
      passengerName: booking.user.name,
    };
  }

  /**
   * What passengers have said, the newest first. Only for the admin.
   *
   * @param {{ onlyComplaints: boolean, trainNumber?: number, afterId?: number }} search
   */
  async function list(search) {
    // One more than we show: so we know if there are others.
    const rows = await feedbackRepository.findFeedback(prisma, {
      ...search,
      limit: FEEDBACK_PER_PAGE + 1,
    });

    return {
      feedback: rows.slice(0, FEEDBACK_PER_PAGE).map(toFeedbackInfo),
      hasMore: rows.length > FEEDBACK_PER_PAGE,
    };
  }

  return { getRatings, list, submit };
}

module.exports = { createFeedbackService };
