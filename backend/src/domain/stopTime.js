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

module.exports = { STOP_TIME_PATTERN, parseStopTime };
