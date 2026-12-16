const {
  CODE_MINUTES,
  FEEDBACK_DAYS,
  REFUND_PAYOUT_MINUTES,
  UPGRADE,
} = require('../config/business');

const FOOTER =
  'This is a learning project, not an official Bangladesh Railway service.';

/**
 * WHY without the name of the user: anyone can type any address into our forms.
 * A stranger must never get a text that someone else wrote.
 *
 * @param {{ code: string }} input
 * @returns savedText is for the page /email. WHY without the code: the code proves
 * that the mailbox belongs to the user. If the website showed it, everyone could
 * verify the address of a stranger (R1.3).
 */
function codeEmail({ code }) {
  const write = (shownCode) =>
    [
      'Hello,',
      `Your code is ${shownCode}. It works for ${CODE_MINUTES} minutes.`,
      'If you did not ask for it, you can ignore this email.',
      FOOTER,
    ].join('\n\n');

  return {
    subject: 'Your verification code',
    text: write(code),
    savedText: write('****** (only in your mailbox)'),
  };
}

/** @param {number} paisa @returns {string} for example "BDT 1,200" or "BDT 315.90" */
function formatTaka(paisa) {
  return `BDT ${(paisa / 100).toLocaleString('en', {
    minimumFractionDigits: paisa % 100 ? 2 : 0,
  })}`;
}

/** @param {{ code: string }} input */
function codeSms({ code }) {
  return `eTrainTicket: your code is ${code}. It works for ${CODE_MINUTES} minutes.`;
}

/**
 * WHY with the train and the money: the user must see what this code does, before
 * somebody talks them into sharing it.
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { code: string, refundPaisa: number }} input
 */
function cancelSms({ code, train, seats, refundPaisa }) {
  const labels = seats.map(({ label }) => label).join(', ');
  return `eTrainTicket: ${code} is your code to CANCEL your ticket for ${train.nameEn} (${train.number}), ${labels}. You get back ${formatTaka(refundPaisa)}. It works for ${CODE_MINUTES} minutes. Never share it.`;
}

/**
 * Tells the owner about a change. WHY it does not show the new value: the old
 * mailbox may belong to someone else by now.
 *
 * @param {{ name: string, what: 'email address' | 'phone number' | 'password' }} input
 */
function changeEmail({ name, what }) {
  return {
    subject: `Your ${what} was changed`,
    text: [
      `Hello ${name},`,
      `The ${what} of your account was changed.`,
      'If this was not you, someone else may know your password.',
      FOOTER,
    ].join('\n\n'),
  };
}

/** @example 'Seats: KA-1, KA-2' or 'Place: Standing, coach KA' */
const writePlaces = ({ isStanding, seats }) =>
  `${isStanding ? 'Place' : 'Seats'}: ${seats.map(({ label }) => label).join(', ')}`;

/** The time in Bangladesh, for example "Sun, 20 Dec 2026, 07:00". */
const MOMENT_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Dhaka',
});

/**
 * The email after the payment (R11.1). WHY without NID and phone: an email can be
 * forwarded.
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { name: string, pnr: string, ticketUrl: string }} input
 */
function ticketEmail({
  name,
  pnr,
  train,
  from,
  to,
  departureAt,
  arrivalAt,
  isStanding,
  seats,
  ticketUrl,
}) {
  const totalPaisa = seats.reduce((sum, { farePaisa }) => sum + farePaisa, 0);

  return {
    subject: `Your ticket: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      isStanding
        ? 'Your payment has arrived, and your standing ticket is booked. You have no seat.'
        : 'Your payment has arrived, and your seats are booked.',
      [
        `PNR: ${pnr}`,
        `Train: ${train.nameEn} (${train.number})`,
        `From: ${from.nameEn}, ${MOMENT_FORMAT.format(departureAt)}`,
        `To: ${to.nameEn}, ${MOMENT_FORMAT.format(arrivalAt)}`,
        writePlaces({ isStanding, seats }),
        `Paid: ${formatTaka(totalPaisa)}`,
      ].join('\n'),
      `Open or print your ticket: ${ticketUrl}`,
      'Show your PNR only to people who must check your ticket.',
      FOOTER,
    ].join('\n\n'),
  };
}

/**
 * The email after the journey (R11.2).
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { name: string, feedbackUrl: string }} input
 */
function feedbackEmail({ name, train, from, to, departureAt, feedbackUrl }) {
  return {
    subject: `How was your journey? ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      `We hope you had a good journey from ${from.nameEn} to ${to.nameEn} with ${train.nameEn} (${train.number}) on ${MOMENT_FORMAT.format(departureAt)}.`,
      `Please rate it. You can also write a review or a complaint: ${feedbackUrl}`,
      `You must log in first. The link works for ${FEEDBACK_DAYS} days after the arrival, and only once.`,
      FOOTER,
    ].join('\n\n'),
  };
}

const writeJourney = ({ train, from, to, departureAt }) =>
  `${train.nameEn} (${train.number}) from ${from.nameEn} to ${to.nameEn} on ${MOMENT_FORMAT.format(departureAt)}`;

/**
 * The email after a ticket was cancelled (R22.12).
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { name: string, refund: { amountPaisa: number, deductionPaisa: number }, bookingUrl: string }} input
 */
function cancelledEmail({ name, refund, bookingUrl, ...journey }) {
  const { seats, train } = journey;
  const addUp = (key) => seats.reduce((total, seat) => total + seat[key], 0);

  return {
    subject: `Your ticket is cancelled: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      `You have cancelled your ticket for ${writeJourney(journey)}. It is not valid any more.`,
      [
        writePlaces(journey),
        `Paid: ${formatTaka(addUp('farePaisa'))}`,
        `Deduction: ${formatTaka(refund.deductionPaisa)}`,
        `Service charge, not refundable: ${formatTaka(addUp('serviceChargePaisa'))}`,
        `You get back: ${formatTaka(refund.amountPaisa)}`,
      ].join('\n'),
      `The money goes back the same way that you paid. In real life, this takes up to 8 working days. In this simulation, it takes about ${REFUND_PAYOUT_MINUTES} minutes. See your refund: ${bookingUrl}`,
      'If this was not you, please change your password.',
      FOOTER,
    ].join('\n\n'),
  };
}

/**
 * The SMS when the railway cancels a trip (R22.11).
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { refundPaisa: number, reason: string, isCounter: boolean }} input isCounter = the customer paid in cash and has no account
 */
function tripCancelledSms({
  train,
  departureAt,
  refundPaisa,
  reason,
  isCounter,
}) {
  const nextStep = isCounter
    ? 'Please bring your ticket and your NID card to a ticket counter.'
    : 'You do not need to do anything.';
  return `eTrainTicket: The railway has cancelled ${train.nameEn} (${train.number}) on ${MOMENT_FORMAT.format(departureAt)}. Reason: ${reason}. You get all your money back: ${formatTaka(refundPaisa)}. ${nextStep}`;
}

/**
 * The email when the railway cancels a trip (R22.11).
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { name: string, refundPaisa: number, reason: string, bookingUrl: string }} input
 */
function tripCancelledEmail({
  name,
  refundPaisa,
  reason,
  bookingUrl,
  ...journey
}) {
  const { train } = journey;

  return {
    subject: `Your train is cancelled: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      `We are sorry. The railway has cancelled ${writeJourney(journey)}. Your ticket is not valid any more.`,
      `Reason: ${reason}`,
      `You get everything back, also the service charge: ${formatTaka(refundPaisa)}. You do not need to do anything.`,
      `The money goes back the same way that you paid. In real life, this takes up to 8 working days. In this simulation, it takes about ${REFUND_PAYOUT_MINUTES} minutes. See your refund: ${bookingUrl}`,
      FOOTER,
    ].join('\n\n'),
  };
}

/**
 * The SMS when a seat is free for a standing passenger (BR-22). It names no seat,
 * because nobody holds one.
 *
 * @param {{ train: { nameEn: string, number: number }, to: object, freeFrom: object, hasAccount: boolean }} input freeFrom = the next stop of the train
 */
function seatFreeSms({ train, to, freeFrom, hasAccount }) {
  const how = hasAccount
    ? 'Open My bookings and click "Look for a free seat", or ask the TTE.'
    : 'Ask the TTE on the train.';

  return `eTrainTicket: A seat is free on ${train.nameEn} (${train.number}) from ${freeFrom.nameEn} to ${to.nameEn}, for ${formatTaka(UPGRADE.PRICE_PAISA)}. ${how} First come, first served.`;
}

/**
 * The email when a seat is free for a standing passenger.
 *
 * @param {{ name: string, train: object, to: object, freeFrom: object, upgradeUrl: string }} input
 */
function seatFreeEmail({ name, train, to, freeFrom, upgradeUrl }) {
  return {
    subject: `A seat is free: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      `You have a standing ticket. A seat is free now from ${freeFrom.nameEn} to ${to.nameEn}. It costs ${formatTaka(UPGRADE.PRICE_PAISA)} more.`,
      `Take it here: ${upgradeUrl}`,
      'Or ask the TTE on the train. First come, first served.',
      FOOTER,
    ].join('\n\n'),
  };
}

/**
 * The SMS after the change to a seat (BR-22).
 *
 * @param {{ train: { nameEn: string, number: number }, to: object, seats: { label: string }[], seatFrom: object }} input
 */
function upgradeDoneSms({ train, to, seats, seatFrom }) {
  return `eTrainTicket: You have seat ${seats[0].label} on ${train.nameEn} (${train.number}) now, from ${seatFrom.nameEn} to ${to.nameEn}. Your PNR is the same.`;
}

/**
 * The email after the change to a seat.
 *
 * @param {{ name: string, pnr: string, train: object, to: object, seats: { label: string }[], seatFrom: object, upgradePaisa: number, ticketUrl: string }} input
 */
function upgradeDoneEmail({
  name,
  pnr,
  train,
  to,
  seats,
  seatFrom,
  upgradePaisa,
  ticketUrl,
}) {
  return {
    subject: `You have a seat now: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      `Your standing ticket is now a ticket with a seat, from ${seatFrom.nameEn} to ${to.nameEn}.`,
      [
        `PNR: ${pnr} (the same as before)`,
        `Seat: ${seats[0].label}`,
        `Paid for the change: ${formatTaka(upgradePaisa)}`,
      ].join('\n'),
      `Open your new ticket: ${ticketUrl}`,
      FOOTER,
    ].join('\n\n'),
  };
}

/**
 * The email after the money went back (R22.12).
 *
 * @param {ReturnType<import('../domain/bookingDetails').describeBooking> & { name: string, amountPaisa: number, bookingUrl: string }} input
 */
function refundPaidEmail({ name, amountPaisa, bookingUrl, ...journey }) {
  return {
    subject: `Your refund is paid: ${formatTaka(amountPaisa)}`,
    text: [
      `Hello ${name},`,
      `We have sent ${formatTaka(amountPaisa)} back to you. It belongs to your booking for ${writeJourney(journey)}.`,
      `This is a simulation, so no real money moves. See your refund: ${bookingUrl}`,
      FOOTER,
    ].join('\n\n'),
  };
}

module.exports = {
  cancelSms,
  cancelledEmail,
  changeEmail,
  codeEmail,
  codeSms,
  feedbackEmail,
  refundPaidEmail,
  seatFreeEmail,
  seatFreeSms,
  ticketEmail,
  tripCancelledEmail,
  tripCancelledSms,
  upgradeDoneEmail,
  upgradeDoneSms,
};
