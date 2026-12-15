const { describeJourney } = require('./journey');
const { formatSeatLabel } = require('./seatLayouts');

/**
 * What every page, check and email about a booking needs.
 *
 * @param {object} booking with trip, stops and seats (see DETAILS in booking.repository.js)
 */
function describeBooking({
  classCode,
  fromStopIndex,
  toStopIndex,
  seats,
  trip,
}) {
  const { stops, ...train } = trip.train;
  const { departureAt, arrivalAt } = describeJourney(
    { serviceDate: trip.serviceDate, stops },
    fromStopIndex,
    toStopIndex,
  );

  return {
    train,
    from: stops[fromStopIndex].station,
    to: stops[toStopIndex].station,
    departureAt,
    arrivalAt,
    seats: seats.map((seat) => ({
      label: formatSeatLabel(seat.coach.code, classCode, seat.seatNumber),
      coachId: seat.coachId,
      seatNumber: seat.seatNumber,
      farePaisa: seat.basePaisa + seat.serviceChargePaisa,
      serviceChargePaisa: seat.serviceChargePaisa,
    })),
  };
}

/** @example maskNumber('1234567890') // '******7890' */
function maskNumber(number) {
  return number.slice(-4).padStart(number.length, '*');
}

/**
 * The person on the ticket (BR-14). The name and the last digits are enough to
 * compare with an ID card (BR-26).
 *
 * @param {{ name: string, nid: string, phone: string }} user
 */
function describePassenger({ name, nid, phone }) {
  return { name, nid: maskNumber(nid), phone: maskNumber(phone) };
}

module.exports = { describeBooking, describePassenger };
