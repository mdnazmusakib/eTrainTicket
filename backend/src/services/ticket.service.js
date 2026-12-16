const {
  describeBooking,
  describePassenger,
  getPassenger,
} = require('../domain/bookingDetails');
const bookingRepository = require('../repositories/booking.repository');

/**
 * Creates the service that says if a ticket is real (R19, BR-26).
 *
 * @param {{ prisma: import('@prisma/client').PrismaClient, now: () => Date }} needs
 */
function createTicketService({ prisma, now }) {
  /**
   * What the paper says. WHY a "type" for each place: people with a standing ticket
   * are in a coach, but have no seat.
   */
  function toTicket(booking) {
    const { train, from, to, departureAt, arrivalAt, isStanding, seats } =
      describeBooking(booking);
    const type = isStanding ? 'STANDING' : 'SEAT';

    return {
      train,
      class: booking.classCode,
      isExtra: booking.isExtra,
      from: from.code,
      to: to.code,
      departureAt,
      arrivalAt,
      seats: seats.map(({ label }) => ({ type, label })),
      passenger: describePassenger(getPassenger(booking)),
    };
  }

  /**
   * WHY a false PNR is a normal answer and no error: it is exactly what the user
   * wants to know.
   *
   * @param {string} pnr
   * @returns {Promise<{
   *   result: 'VALID' | 'JOURNEY_OVER' | 'CANCELLED' | 'REFUNDED' | 'FAKE',
   *   ticket: ReturnType<typeof toTicket> | null,
   * }>} the details only for a ticket that was used or can be used
   */
  async function check(pnr) {
    const booking = await bookingRepository.findByPnr(prisma, pnr);
    if (!booking) {
      return { result: 'FAKE', ticket: null };
    }
    if (booking.status !== 'CONFIRMED') {
      const isRefunded = booking.payments.some(({ refund }) => refund);
      return { result: isRefunded ? 'REFUNDED' : 'CANCELLED', ticket: null };
    }

    // The job has not cancelled this booking yet (R22.11).
    if (booking.trip.cancelledAt) {
      return { result: 'CANCELLED', ticket: null };
    }

    const ticket = toTicket(booking);
    return {
      result: ticket.arrivalAt <= now() ? 'JOURNEY_OVER' : 'VALID',
      ticket,
    };
  }

  return { check };
}

module.exports = { createTicketService };
