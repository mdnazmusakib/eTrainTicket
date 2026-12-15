const STOP_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(\+1)?$/;

/**
 * Converts a timetable time into numbers the database can compare.
 *
 * @example parseStopTime('00:28+1') // { minutes: 28, dayOffset: 1 }
 *
 * @param {string} text "HH:MM", or "HH:MM+1" for the next day
 * @returns {{ minutes: number, dayOffset: 0 | 1 }} minutes after midnight, and the day
 * @throws {Error} when the text is not a valid time
 */
function parseStopTime(text) {
  const match = STOP_TIME_PATTERN.exec(text);

  if (!match) {
    throw new Error(`Invalid stop time: "${text}"`);
  }

  const [, hours, minutes, nextDay] = match;

  return {
    minutes: Number(hours) * 60 + Number(minutes),
    dayOffset: nextDay ? 1 : 0,
  };
}

/**
 * The way back: numbers from the database as a timetable time.
 *
 * @example formatStopTime(28, 1) // '00:28+1'
 *
 * @param {number | null} minutes after midnight
 * @param {number | null} dayOffset 1 = the next day
 * @returns {string | null} null when there is no time, for example the arrival at the origin
 */
function formatStopTime(minutes, dayOffset) {
  if (minutes === null) {
    return null;
  }

  const twoDigits = (number) => String(number).padStart(2, '0');
  const time = `${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`;

  return dayOffset ? `${time}+1` : time;
}

module.exports = { STOP_TIME_PATTERN, formatStopTime, parseStopTime };
