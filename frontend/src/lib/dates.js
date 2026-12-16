const DAY_MS = 24 * 60 * 60 * 1000;
// Bangladesh has no summer time, so this is always right.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** Tickets are on sale for today and this many more days (BR-17). */
const SALE_DAYS = 10;

const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Dhaka',
});

const MOMENT_FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Dhaka',
});

/**
 * @param {string} moment for example "2026-12-14T20:30:00.000Z"
 * @returns {string} the time in Bangladesh, for example "15 Dec 2026, 02:30"
 */
export function formatMoment(moment) {
  return MOMENT_FORMAT.format(new Date(moment));
}

/**
 * The calendar day in Bangladesh, also when the user is in another country.
 *
 * @param {Date} moment
 * @returns {string} for example "2026-12-20"
 */
export function toDhakaDay(moment) {
  return new Date(moment.getTime() + DHAKA_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/**
 * @param {string} day for example "2026-12-31"
 * @param {number} count can be negative
 * @returns {string} for example "2027-01-01"
 */
export function addDays(day, count) {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** @returns {{ first: string, last: string }} The days that have tickets on sale. */
export function getSaleDays() {
  const first = toDhakaDay(new Date(Date.now()));

  return { first, last: addDays(first, SALE_DAYS) };
}

/** @param {string} day */
export function isOnSale(day) {
  const { first, last } = getSaleDays();

  // Days like "2026-12-20" have the same order as text and as dates.
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= first && day <= last;
}

/** @param {string} day @returns {string} for example "Sun, 20 Dec 2026" */
export function formatDay(day) {
  return DAY_FORMAT.format(new Date(day));
}

/** @returns {string} for example "Sun, 20 Dec 2026 to Tue, 22 Dec 2026" */
export function formatPeriod(firstDate, lastDate) {
  return firstDate === lastDate
    ? formatDay(firstDate)
    : `${formatDay(firstDate)} to ${formatDay(lastDate)}`;
}

/**
 * @param {string} moment for example "2026-12-20T01:00:00.000Z"
 * @param {string} day the day of the search
 * @returns {string} the time in Bangladesh, for example "07:00" or "00:50 (+1 day)"
 */
export function formatTime(moment, day) {
  const time = TIME_FORMAT.format(new Date(moment));
  const daysLater =
    (Date.parse(toDhakaDay(new Date(moment))) - Date.parse(day)) / DAY_MS;

  if (daysLater === 0) {
    return time;
  }
  return `${time} (+${daysLater} day${daysLater === 1 ? '' : 's'})`;
}

/** @returns {string} for example "5 h 30 min" */
export function formatDuration(start, end) {
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60_000);

  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
