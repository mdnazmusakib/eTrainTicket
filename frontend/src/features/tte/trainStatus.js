import { formatMoment } from '../../lib/dates';

/**
 * Where a train really is: only what a TTE has pressed. We have no GPS.
 *
 * @param {{ position: string | null, timetable: { phase: string } }} trip
 * @param {(code: string) => string} nameOf the name of a station
 * @returns {string}
 */
export function describePosition({ position, timetable }, nameOf) {
  if (position) {
    return `Last station: ${nameOf(position)}`;
  }

  return timetable.phase === 'BEFORE'
    ? 'The train has not left yet.'
    : 'No TTE has marked this train yet.';
}

/**
 * Where the train should be now. It is only information: it frees no seat, and
 * sends no message.
 *
 * @param {{ phase: 'BEFORE' | 'AT' | 'BETWEEN' | 'OVER', station: string, next: string | null, time: string }} timetable
 * @param {(code: string) => string} nameOf
 * @returns {string}
 */
export function describeTimetable({ phase, station, next, time }, nameOf) {
  const moment = formatMoment(time);

  return {
    BEFORE: `By the timetable: leaves ${nameOf(station)} on ${moment}`,
    AT: `By the timetable: at ${nameOf(station)}, leaves on ${moment}`,
    BETWEEN: `By the timetable: between ${nameOf(station)} and ${nameOf(next)}, arrives on ${moment}`,
    OVER: `By the timetable: arrived at ${nameOf(station)} on ${moment}`,
  }[phase];
}
