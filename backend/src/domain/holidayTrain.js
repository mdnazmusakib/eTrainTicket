const { HOLIDAY_NUMBERS } = require('../config/business');

const MINUTES_PER_DAY = 24 * 60;

/** Minutes after the midnight before the journey. null stays null. */
const toTotal = (minutes, dayOffset) =>
  minutes === null ? null : dayOffset * MINUTES_PER_DAY + minutes;

/** The way back: a time of the day, and the day. */
function toStopTime(total) {
  if (total === null) {
    return { minutes: null, dayOffset: null };
  }
  return {
    minutes: total % MINUTES_PER_DAY,
    dayOffset: Math.floor(total / MINUTES_PER_DAY),
  };
}

/**
 * Makes the timetable of a holiday train from the one of a normal train (R2.3).
 * Only some stations stay. All times move together, and the distances start
 * again at 0.
 *
 * WHY no limit for the last time: the longest normal train needs 13 hours. So
 * also with a start at 23:59, it arrives on the next day and not later.
 *
 * @example 07:00 CGP, 08:30 FNN, 12:00 DAC, without CGP, start 22:00:
 *   22:00 FNN, 01:30+1 DAC
 *
 * @template {{ km: number, arriveMin: number | null, arriveDayOffset: number | null, departMin: number | null, departDayOffset: number | null, station: { code: string } }} T
 * @param {T[]} stops of the normal train, in route order
 * @param {{ stationCodes: string[], startMin: number }} wish the stations that stay, in any order, and the new start as minutes after midnight
 * @returns {T[]} in route order
 */
function buildHolidayStops(stops, { stationCodes, startMin }) {
  const kept = stops.filter(({ station }) =>
    stationCodes.includes(station.code),
  );
  const [first] = kept;
  const shift = startMin - toTotal(first.departMin, first.departDayOffset);
  const move = (minutes, dayOffset) => {
    const total = toTotal(minutes, dayOffset);
    return toStopTime(total === null ? null : total + shift);
  };

  return kept.map((stop, index) => {
    // Nobody arrives at the first station, and nobody leaves from the last one.
    const arrival =
      index === 0
        ? toStopTime(null)
        : move(stop.arriveMin, stop.arriveDayOffset);
    const departure =
      index === kept.length - 1
        ? toStopTime(null)
        : move(stop.departMin, stop.departDayOffset);

    return {
      ...stop,
      km: stop.km - first.km,
      arriveMin: arrival.minutes,
      arriveDayOffset: arrival.dayOffset,
      departMin: departure.minutes,
      departDayOffset: departure.dayOffset,
    };
  });
}

/**
 * The number for the next holiday train. A number is never used again, so an old
 * ticket never shows the wrong train (Sakib, 2026-12-16).
 *
 * @param {number | null} lastNumber the highest number until now
 * @returns {number | null} null when all 99 are used
 */
function getNextNumber(lastNumber) {
  const next = lastNumber === null ? HOLIDAY_NUMBERS.FIRST : lastNumber + 1;

  return next <= HOLIDAY_NUMBERS.LAST ? next : null;
}

/** @param {number} number @returns {boolean} */
function isHolidayNumber(number) {
  return number >= HOLIDAY_NUMBERS.FIRST && number <= HOLIDAY_NUMBERS.LAST;
}

module.exports = { buildHolidayStops, getNextNumber, isHolidayNumber };
