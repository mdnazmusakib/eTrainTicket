/** How many days have trips: today and the next 10. Sales open 10 days before departure (BR-13). */
const TRIP_DAYS = 11;

/**
 * The coaches of every train, in order from the first coach (BR-42). The berth
 * classes are last and only night trains get them, so every other class has
 * the same coach codes on every train.
 */
const DEFAULT_COACHES = Object.freeze([
  { classCode: 'SHOVAN', count: 6 },
  { classCode: 'S_CHAIR', count: 4 },
  { classCode: 'F_SEAT', count: 2 },
  { classCode: 'F_CHAIR', count: 2 },
  { classCode: 'SNIGDHA', count: 3 },
  { classCode: 'AC_S', count: 2 },
  { classCode: 'AC_B', count: 1 },
  { classCode: 'F_BERTH', count: 1 },
]);

/**
 * Coach codes in Bangla letter order (BR-46). Letters whose English spelling
 * would repeat are left out, because a code must be unique in one train.
 */
const COACH_CODES = Object.freeze([
  'KA',
  'KHA',
  'GA',
  'GHA',
  'UMA',
  'CHA',
  'SCHA',
  'JA',
  'JHA',
  'NEO',
  'TA',
  'THA',
  'DA',
  'DHA',
  'PA',
  'PHA',
  'BA',
  'BHA',
  'MA',
  'RA',
  'LA',
]);

/** How long an access token works (BR-04). */
const ACCESS_TOKEN_MINUTES = 15;

/** A login ends after this many days without using the app (BR-04). */
const REFRESH_TOKEN_DAYS = 7;

/**
 * A replaced refresh token still works this long. Two tabs can refresh at the
 * same moment, or the answer can get lost on a bad connection.
 */
const REFRESH_GRACE_SECONDS = 10;

/** How long the 6-digit email code works (BR-01). */
const CODE_MINUTES = 10;

/** After this many wrong tries, a code no longer works (BR-01). */
const CODE_MAX_TRIES = 5;

const MINUTE_MS = 60 * 1000;

/** At most "limit" requests in any period of "windowMs" (BR-32). */
const RATE_LIMITS = Object.freeze({
  LOGIN: { name: 'login', limit: 5, windowMs: MINUTE_MS },
  // Wrong logins for one phone number, from all IP addresses together.
  WRONG_LOGIN: { name: 'wrong-login', limit: 10, windowMs: 15 * MINUTE_MS },
  REGISTER: { name: 'register', limit: 10, windowMs: 60 * MINUTE_MS },
  // Email and SMS codes together.
  CODE: { name: 'code', limit: 3, windowMs: 10 * MINUTE_MS },
  // Code emails to one address, from all accounts together.
  CODE_ADDRESS: { name: 'code-address', limit: 5, windowMs: 60 * MINUTE_MS },
  // Tries of the current password by a logged-in user.
  PASSWORD: { name: 'password', limit: 5, windowMs: MINUTE_MS },
});

module.exports = {
  ACCESS_TOKEN_MINUTES,
  COACH_CODES,
  CODE_MAX_TRIES,
  CODE_MINUTES,
  DEFAULT_COACHES,
  RATE_LIMITS,
  REFRESH_GRACE_SECONDS,
  REFRESH_TOKEN_DAYS,
  TRIP_DAYS,
};
