const { CODE_MINUTES } = require('../config/business');

const FOOTER =
  'This is a learning project, not an official Bangladesh Railway service.';

/** @param {{ name: string, code: string }} input */
function codeEmail({ name, code }) {
  return {
    subject: 'Your verification code',
    text: [
      `Hello ${name},`,
      `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`,
      'If you did not ask for it, you can ignore this email.',
      FOOTER,
    ].join('\n\n'),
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

module.exports = { changeEmail, codeEmail, codeSms };
