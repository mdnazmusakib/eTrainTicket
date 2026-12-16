// BEGINNER VERSION, only for learning. It is simple, and it works when one person
// uses it at a time. explanation.md says what breaks with many people.
const { describeBooking } = require('../domain/bookingDetails');
const { ConflictError, NotFoundError } = require('../lib/errors');
const { DETAILS } = require('../repositories/booking.repository');

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

function createFeedbackService({ prisma, now }) {
  async function submit(userId, bookingId, input) {
    // 1. Is it a booking of this user?
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, userId: userId },
      include: { trip: true, feedback: true },
    });
    if (!booking) {
      throw new NotFoundError('There is no such booking.');
    }

    // 2. May the user rate it now?
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictError('FEEDBACK_NONE', 'You can rate only a paid journey.');
    }
    if (booking.feedback) {
      throw new ConflictError('FEEDBACK_DONE', 'You have already rated this journey.');
    }
    const timeAfterArrival = now() - booking.arrivalAt;
    if (timeAfterArrival < 0) {
      throw new ConflictError('FEEDBACK_TOO_EARLY', 'You can rate this journey after the arrival.');
    }
    if (timeAfterArrival >= THIRTY_DAYS) {
      throw new ConflictError('FEEDBACK_CLOSED', 'The time to rate this journey is over.');
    }

    // 3. Save what the passenger says.
    await prisma.feedback.create({
      data: {
        bookingId: bookingId,
        stars: input.stars,
        review: input.review,
        complaint: input.complaint,
        createdAt: now(),
      },
    });

    // 4. Read the old sum, add the new stars, write the new sum.
    if (input.stars) {
      const trainId = booking.trip.trainId;
      const old = await prisma.trainRating.findUnique({ where: { trainId: trainId } });
      if (old) {
        await prisma.trainRating.update({
          where: { trainId: trainId },
          data: {
            starsSum: old.starsSum + input.stars,
            ratingCount: old.ratingCount + 1,
          },
        });
      } else {
        await prisma.trainRating.create({
          data: { trainId: trainId, starsSum: input.stars, ratingCount: 1 },
        });
      }
    }
  }

  async function getRatings(trainNumbers) {
    const ratings = {};
    // One question for every train.
    for (const trainNumber of trainNumbers) {
      const rating = await prisma.trainRating.findFirst({
        where: { train: { number: trainNumber } },
      });
      if (rating) {
        const average = rating.starsSum / rating.ratingCount;
        ratings[trainNumber] = {
          average: Math.round(average * 10) / 10,
          count: rating.ratingCount,
        };
      }
    }

    return (trainNumber) => ratings[trainNumber] ?? null;
  }

  async function list({ onlyComplaints, trainNumber, afterId }) {
    const where = {};
    if (onlyComplaints) {
      where.complaint = { not: null };
    }
    if (trainNumber) {
      where.booking = { trip: { train: { number: trainNumber } } };
    }
    if (afterId) {
      where.id = { lt: afterId };
    }
    const rows = await prisma.feedback.findMany({
      where: where,
      orderBy: { id: 'desc' },
      take: 21,
      include: { booking: { select: DETAILS } },
    });

    const feedback = [];
    for (const row of rows.slice(0, 20)) {
      const journey = describeBooking(row.booking);
      feedback.push({
        id: row.id,
        stars: row.stars,
        review: row.review,
        complaint: row.complaint,
        createdAt: row.createdAt,
        train: journey.train,
        from: journey.from.nameEn,
        to: journey.to.nameEn,
        departureAt: journey.departureAt,
        pnr: row.booking.pnr,
        passengerName: row.booking.user.name,
      });
    }

    return { feedback: feedback, hasMore: rows.length > 20 };
  }

  return { getRatings, list, submit };
}

module.exports = { createFeedbackService };
