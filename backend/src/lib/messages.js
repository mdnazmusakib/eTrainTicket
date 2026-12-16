const { CODE_MINUTES, FEEDBACK_DAYS } = require('../config/business');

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

/** @param {{ code: string }} input */
function codeSms({ code }) {
  return `eTrainTicket: your code is ${code}. It works for ${CODE_MINUTES} minutes.`;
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
  seats,
  ticketUrl,
}) {
  const totalPaisa = seats.reduce((sum, { farePaisa }) => sum + farePaisa, 0);

  return {
    subject: `Your ticket: ${train.nameEn} (${train.number})`,
    text: [
      `Hello ${name},`,
      'Your payment has arrived, and your seats are booked.',
      [
        `PNR: ${pnr}`,
        `Train: ${train.nameEn} (${train.number})`,
        `From: ${from.nameEn}, ${MOMENT_FORMAT.format(departureAt)}`,
        `To: ${to.nameEn}, ${MOMENT_FORMAT.format(arrivalAt)}`,
        `Seats: ${seats.map(({ label }) => label).join(', ')}`,
        `Paid: BDT ${(totalPaisa / 100).toLocaleString('en')}`,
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

module.exports = {
  changeEmail,
  codeEmail,
  codeSms,
  feedbackEmail,
  ticketEmail,
};
