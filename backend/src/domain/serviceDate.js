const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

// Bangladesh is always 6 hours ahead of UTC. It has no summer time.
const DHAKA_OFFSET_MS = 6 * 60 * MS_PER_MINUTE;

/**
 * A service date is a calendar day in Bangladesh, stored as a Date at 00:00 UTC
 * of that day. WHY UTC: PostgreSQL "date" columns arrive in this form, and the
 * result never depends on the time zone of the computer.
 *
 * @typedef {Date} ServiceDate
 */

/**
 * @example toServiceDate(new Date('2026-12-14T18:30:00Z')) // 15 December: 00:30 in Dhaka
 *
 * @param {Date} moment
 * @returns {ServiceDate} the date in Bangladesh at this moment
 */
function toServiceDate(moment) {
  const dhakaTime = moment.getTime() + DHAKA_OFFSET_MS;

  return new Date(Math.floor(dhakaTime / MS_PER_DAY) * MS_PER_DAY);
}

/**
 * @param {ServiceDate} serviceDate
 * @param {number} days
 * @returns {ServiceDate}
 */
function addDays(serviceDate, days) {
  return new Date(serviceDate.getTime() + days * MS_PER_DAY);
}

/**
 * @example toDayText(new Date('2026-12-20T00:00:00Z')) // '2026-12-20'
 *
 * @param {ServiceDate} serviceDate
 * @returns {string}
 */
function toDayText(serviceDate) {
  return serviceDate.toISOString().slice(0, 10);
}

/**
 * Says whether a train leaves its origin on this date. A train that left the
 * evening before may still be running on its off day (R2.2).
 *
 * @param {number | null} offDay 0 = Sunday ... 6 = Saturday; null = runs every day
 * @param {ServiceDate} serviceDate
 * @returns {boolean}
 */
function runsOnDate(offDay, serviceDate) {
  return serviceDate.getUTCDay() !== offDay;
}

/**
 * Turns a time of the timetable into an exact moment.
 *
 * @param {ServiceDate} serviceDate
 * @param {number} minutes after midnight in Bangladesh, for example 420 = 07:00
 * @param {number} [dayOffset] 1 = on the day after the service date
 * @returns {Date}
 */
function toMoment(serviceDate, minutes, dayOffset = 0) {
  return new Date(
    addDays(serviceDate, dayOffset).getTime() +
      minutes * MS_PER_MINUTE -
      DHAKA_OFFSET_MS,
  );
}

module.exports = { addDays, runsOnDate, toDayText, toMoment, toServiceDate };
