/** All trains of a day go on sale together at 00:00, this many days before (BR-17). */
const SALES_OPEN_DAYS = 10;

/**
 * How many days have trips: today, the 10 days on sale, and 1 more (BR-13). The
 * last day is ready before its sale opens at 00:00.
 */
const TRIP_DAYS = SALES_OPEN_DAYS + 2;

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

/** Fare per km of each class, in paisa: 135 = 1.35 taka (BR-23). No other rates exist. */
const RATES_PAISA_PER_KM = Object.freeze({
  AC_B: 575,
  AC_S: 385,
  SNIGDHA: 320,
  F_BERTH: 335,
  F_SEAT: 225,
  F_CHAIR: 205,
  S_CHAIR: 165,
  SHOVAN: 135,
});

/** What a seat in an XTRA coach or a holiday train costs more, in percent (R25.2, BR-43). */
const EXTRA_COACH_SURCHARGE_PERCENT = Object.freeze({
  AC_B: 30,
  AC_S: 30,
  SNIGDHA: 30,
  F_BERTH: 30,
  F_SEAT: 30,
  F_CHAIR: 30,
  S_CHAIR: 20,
  SHOVAN: 20,
});

/** XTRA coaches of one train on one day, all classes together (BR-40). */
const MAX_EXTRA_COACHES = 5;

/** The longest period of XTRA coaches, first and last day included (BR-40). */
const MAX_EXTRA_COACH_DAYS = 30;

/** The numbers of holiday trains. The normal ones are 701 to 828 (BR-40). */
const HOLIDAY_NUMBERS = Object.freeze({ FIRST: 901, LAST: 999 });

/** The longest period of a holiday train, first and last day included (BR-40). */
const MAX_HOLIDAY_DAYS = 30;

/** All classes together, as many as a normal night train has (BR-40, BR-42). */
const MAX_HOLIDAY_COACHES = 21;

/** A short journey pays for at least this part of the whole route (BR-24). */
const MIN_DISTANCE_PERCENT = 60;

/** Added to every ticket: 20 taka, only for online users (BR-23; Sakib, 2026-12-16). */
const SERVICE_CHARGE_PAISA = Object.freeze({ ONLINE: 2_000, COUNTER: 0 });

/**
 * Standing tickets (R12, BR-21, BR-23). Sakib, 2026-12-15 and 2026-12-16: the fare
 * is half of the SHOVAN fare, but never below or above these limits. The sale
 * starts at 00:00 on the day before the journey. The database also has the 5.
 */
const STANDING = Object.freeze({
  CLASS_CODE: 'SHOVAN',
  MAX_PER_COACH: 5,
  MIN_FARE_PAISA: 6_000,
  MAX_FARE_PAISA: 12_000,
  OPEN_DAYS: 1,
});

/**
 * The change from a standing ticket to a seat (BR-22). Sakib, 2026-12-16: always 50
 * taka, and 5 minutes to pay online. After a hold without a payment, the passenger
 * waits before the next one, so nobody can block a seat for free.
 */
const UPGRADE = Object.freeze({
  CLASS_CODE: STANDING.CLASS_CODE,
  PRICE_PAISA: 5_000,
  HOLD_MINUTES: 5,
  WAIT_MINUTES: 5,
});

/** From this moment on, every journey can be booked (BR-17). */
const OPEN_POOL_HOURS = 48;

/**
 * Sales end this long before the train leaves the passenger's station (BR-17). The
 * counter sells until the last moment (BR-06).
 */
const SALES_CLOSE_MINUTES = Object.freeze({ ONLINE: 30, COUNTER: 0 });

/** How long chosen seats are kept, from the click on "Continue" (BR-09). */
const HOLD_MINUTES = 8;

/** Starting the payment adds this to the time that is left, only once (BR-09). */
const PAYMENT_EXTRA_MINUTES = 2;

/**
 * The payment page closes this long before the seats are free again (BR-09), so
 * the confirmation can still come in time.
 */
const PAYMENT_CLOSE_MINUTES = 1;

/** After this time without a result, we stop asking the payment service (BR-37). */
const PAYMENT_CHECK_HOURS = 24;

/**
 * A failed or cancelled payment is asked again for this long. The page of the
 * payment company may still be open in another tab (BR-37).
 */
const PAYMENT_RECHECK_HOURS = 1;

/**
 * After so many tries in a row without an answer, a payment company cannot be
 * chosen for some minutes (BR-50).
 */
const COMPANY_PAUSE_TRIES = 2;
const COMPANY_PAUSE_MINUTES = 2;

/** How many past journeys the list shows at a time (R21.3). */
const PAST_BOOKINGS_PER_PAGE = 10;

/**
 * An email that could not be sent is tried again after these waits, so 5 more
 * times. A mail server can be down for some hours.
 */
const EMAIL_RETRY_MINUTES = Object.freeze([1, 5, 15, 60, 240]);

/** The feedback email comes so long after the arrival of the passenger (BR-27). */
const FEEDBACK_EMAIL_MINUTES = 60;

/** A journey can be rated for so many days after the arrival (BR-27). */
const FEEDBACK_DAYS = 30;

/** For the review and for the complaint. The database checks it too. */
const FEEDBACK_TEXT_LENGTH = 1_000;

/** How many the admin sees at a time. */
const FEEDBACK_PER_PAGE = 20;

/** The pages /email and /sms show only messages that are not older (Sakib, 2026-12-16). */
const MESSAGE_PAGE_DAYS = 3;

/** How many of their own emails a user sees at a time. */
const EMAILS_PER_PAGE = 20;

/**
 * What the railway keeps when a passenger cancels (R22.1 to R22.5). The time counts
 * until the train leaves its first station (Sakib, 2026-12-16). "fromHours" is part
 * of the row, so exactly 48 hours is still the cheapest one (BR-38). Below the last
 * row, no ticket can be cancelled.
 */
const REFUND_SLABS = Object.freeze([
  // The minimum of the first row is different for each class, see below.
  { fromHours: 48, percent: 10 },
  { fromHours: 24, percent: 25, minimumPaisa: 4_000 },
  { fromHours: 12, percent: 50, minimumPaisa: 4_000 },
  { fromHours: 6, percent: 75, minimumPaisa: 4_000 },
]);

/** For each seat: 40 taka with AC, 30 in first class, 25 for all others (R22.1). */
const REFUND_EARLY_MINIMUM_PAISA = Object.freeze({
  AC_B: 4_000,
  AC_S: 4_000,
  SNIGDHA: 4_000,
  F_BERTH: 3_000,
  F_SEAT: 3_000,
  F_CHAIR: 3_000,
  S_CHAIR: 2_500,
  SHOVAN: 2_500,
});

/**
 * A refund is paid out so long after it was saved. In real life, it takes up to 8
 * working days (BR-41).
 */
const REFUND_PAYOUT_MINUTES = 10;

/** The wait for the same trip after the 1st, 2nd, 3rd and every further unpaid hold (BR-32). */
const HOLD_WAIT_MINUTES = Object.freeze([5, 10, 20, 30]);

/** After so much time without an unpaid hold, the count starts again (BR-32). */
const HOLD_WAIT_RESET_HOURS = 2;

/** A release in the first minutes does not count as unpaid, some times per trip and day (BR-32). */
const FREE_RELEASE_MINUTES = 2;
const FREE_RELEASES_PER_DAY = 3;

/** For one person on one day, all trains together (BR-08). The database checks it too. */
const MAX_TICKETS_PER_DAY = 4;

/** The short Redis lock ends by itself after this time, also when a server crashes (BR-31). */
const SEAT_LOCK_MS = 5_000;

/** Only stations in this first part of the route get a quota (BR-19). */
const QUOTA_CUTOFF_PERCENT = 65;

/**
 * How long saved answers may be used (BR-30). WHY the timetable is not longer:
 * after a change, people see the new one at the latest in one hour.
 */
const CACHE_SECONDS = Object.freeze({ TIMETABLE: 60 * 60, SEARCH: 30 });

/** How many of the last searches a user sees (BR-35). */
const RECENT_SEARCHES = 5;

const MINUTE_MS = 60 * 1000;

/** At most "limit" requests in any period of "windowMs" (BR-32). */
const RATE_LIMITS = Object.freeze({
  // Everything that one logged-in user does, on all pages together. A busy seat
  // page needs about 70, so people never see this limit. Programs do.
  USER: { name: 'user', limit: 300, windowMs: MINUTE_MS },
  // WHY so many: thousands of phones of one mobile company can share one address.
  // WRONG_LOGIN protects each account.
  LOGIN: { name: 'login', limit: 20, windowMs: MINUTE_MS },
  // Wrong logins for one phone number, from all IP addresses together.
  WRONG_LOGIN: { name: 'wrong-login', limit: 10, windowMs: 15 * MINUTE_MS },
  REGISTER: { name: 'register', limit: 30, windowMs: 60 * MINUTE_MS },
  // Every page load asks once for a new access token.
  REFRESH: { name: 'refresh', limit: 120, windowMs: MINUTE_MS },
  // Email and SMS codes together.
  CODE: { name: 'code', limit: 3, windowMs: 10 * MINUTE_MS },
  // Code emails to one address, from all accounts together.
  CODE_ADDRESS: { name: 'code-address', limit: 5, windowMs: 60 * MINUTE_MS },
  // Tries of the current password by a logged-in user.
  PASSWORD: { name: 'password', limit: 5, windowMs: MINUTE_MS },
  SEARCH: { name: 'search', limit: 60, windowMs: MINUTE_MS },
  // One seat page asks at most once a second, also when many seats change.
  SEAT_MAP: {
    name: 'seat-map',
    limit: 120,
    windowMs: 60_000,
  },
  HOLD: { name: 'hold', limit: 10, windowMs: MINUTE_MS },
  // For one staff member. More than anybody can type.
  COUNTER_SALE: { name: 'counter-sale', limit: 30, windowMs: MINUTE_MS },
  // For one TTE: stations, and changes to a seat.
  TTE: { name: 'tte', limit: 30, windowMs: MINUTE_MS },
  PAYMENT: { name: 'payment', limit: 10, windowMs: MINUTE_MS },
  // For one payment: how often a message or a browser makes us ask the company.
  PAYMENT_RESULT: { name: 'payment-result', limit: 10, windowMs: MINUTE_MS },
  // Enough for somebody at the train door, and too few to guess a PNR (R19.3).
  TICKET_CHECK: { name: 'ticket-check', limit: 30, windowMs: MINUTE_MS },
});

/** One user can have this many seat pages open at the same time (BR-32). */
const MAX_LIVE_CONNECTIONS = 10;

module.exports = {
  ACCESS_TOKEN_MINUTES,
  CACHE_SECONDS,
  COACH_CODES,
  CODE_MAX_TRIES,
  CODE_MINUTES,
  COMPANY_PAUSE_MINUTES,
  COMPANY_PAUSE_TRIES,
  DEFAULT_COACHES,
  EMAILS_PER_PAGE,
  EMAIL_RETRY_MINUTES,
  EXTRA_COACH_SURCHARGE_PERCENT,
  FEEDBACK_DAYS,
  FEEDBACK_EMAIL_MINUTES,
  FEEDBACK_PER_PAGE,
  FEEDBACK_TEXT_LENGTH,
  FREE_RELEASE_MINUTES,
  FREE_RELEASES_PER_DAY,
  HOLD_MINUTES,
  HOLIDAY_NUMBERS,
  HOLD_WAIT_MINUTES,
  HOLD_WAIT_RESET_HOURS,
  MAX_LIVE_CONNECTIONS,
  MAX_EXTRA_COACHES,
  MAX_EXTRA_COACH_DAYS,
  MAX_HOLIDAY_COACHES,
  MAX_HOLIDAY_DAYS,
  MAX_TICKETS_PER_DAY,
  MESSAGE_PAGE_DAYS,
  MIN_DISTANCE_PERCENT,
  OPEN_POOL_HOURS,
  PAST_BOOKINGS_PER_PAGE,
  PAYMENT_CHECK_HOURS,
  PAYMENT_CLOSE_MINUTES,
  PAYMENT_EXTRA_MINUTES,
  PAYMENT_RECHECK_HOURS,
  QUOTA_CUTOFF_PERCENT,
  RATE_LIMITS,
  RATES_PAISA_PER_KM,
  RECENT_SEARCHES,
  REFRESH_GRACE_SECONDS,
  REFRESH_TOKEN_DAYS,
  REFUND_EARLY_MINIMUM_PAISA,
  REFUND_PAYOUT_MINUTES,
  REFUND_SLABS,
  SALES_CLOSE_MINUTES,
  SALES_OPEN_DAYS,
  SEAT_LOCK_MS,
  SERVICE_CHARGE_PAISA,
  STANDING,
  TRIP_DAYS,
  UPGRADE,
};
