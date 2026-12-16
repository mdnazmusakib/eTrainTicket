const { describeJourney } = require('./journey');
const { formatSeatLabel } = require('./seatLayouts');

/**
 * The name of a place. A standing ticket has a coach, but no seat (R12).
 *
 * @example 'KA-12' or 'Standing, coach KA'
 */
function formatPlaceLabel({ coach, seatNumber }, classCode) {
  return seatNumber === null
    ? `Standing, coach ${coach.code}`
    : formatSeatLabel(coach.code, classCode, seatNumber);
}

/**
 * What every page, check and email about a booking needs.
 *
 * @param {object} booking with trip, stops and seats (see DETAILS in booking.repository.js)
 */
function describeBooking({
  classCode,
  isStanding,
  fromStopIndex,
  toStopIndex,
  seats,
  trip,
  upgrades = [],
}) {
  const { stops, ...train } = trip.train;
  // The change from standing to a seat, on the train (BR-22).
  const upgrade = upgrades.find(({ status }) => status === 'DONE');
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
    isStanding,
    seats: seats.map((seat) => ({
      label: formatPlaceLabel(seat, classCode),
      coachId: seat.coachId,
      seatNumber: seat.seatNumber,
      farePaisa: seat.basePaisa + seat.serviceChargePaisa,
      serviceChargePaisa: seat.serviceChargePaisa,
    })),
    upgradePaisa: upgrade?.pricePaisa ?? 0,
    // From this station on, the passenger has the seat. null without a change.
    seatFrom: stops[upgrade?.fromStopIndex]?.station ?? null,
  };
}

/**
 * Who travels: the owner of the account, or the customer of the counter, who has
 * no account (BR-06, BR-14).
 *
 * @param {object} booking
 * @returns {{ name: string, nid: string, phone: string }}
 */
function getPassenger({ user, customerName, customerNid, customerPhone }) {
  return user ?? { name: customerName, nid: customerNid, phone: customerPhone };
}

/** @example maskNumber('1234567890') // '******7890' */
function maskNumber(number) {
  return number.slice(-4).padStart(number.length, '*');
}

/** @example maskEmail('rahim@example.com') // 'r***@example.com' */
function maskEmail(email) {
  return `${email[0]}***${email.slice(email.lastIndexOf('@'))}`;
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

module.exports = {
  describeBooking,
  describePassenger,
  formatPlaceLabel,
  getPassenger,
  maskEmail,
  maskNumber,
};
