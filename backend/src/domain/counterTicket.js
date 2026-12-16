const {
  describeBooking,
  describePassenger,
  getPassenger,
} = require('./bookingDetails');
const { getCancellation, isRefundable } = require('./refundPolicy');

/**
 * A counter ticket as the staff sees it: to print it, and to pay it back. It has
 * the same names as a booking on the website, so the pages can share their parts.
 *
 * @param {object} booking with the details of the booking repository
 * @param {Date} now
 */
function describeCounterTicket(booking, now) {
  const { id, status, classCode, isExtra, pnr, trip, createdAt } = booking;
  const { train, from, to, departureAt, arrivalAt, isStanding, seats } =
    describeBooking(booking);

  return {
    id,
    status,
    pnr,
    trip: { id: trip.id, train, cancelReason: trip.cancelReason },
    class: classCode,
    isExtra,
    isStanding,
    isRefundable: isRefundable(booking),
    from: from.code,
    to: to.code,
    departureAt,
    arrivalAt,
    seats,
    totalPaisa: seats.reduce((sum, { farePaisa }) => sum + farePaisa, 0),
    soldAt: createdAt,
    // Only the last 4 digits, also for staff (DB5).
    passenger: describePassenger(getPassenger(booking)),
    cancellation: status === 'CONFIRMED' ? getCancellation(booking, now) : null,
    // A counter ticket has one payment in cash, so also at most one refund.
    refund: booking.payments[0].refund,
  };
}

module.exports = { describeCounterTicket };
