import { formatMoment } from '../../lib/dates';

/**
 * Where a train is, in words. The server calculates it from the timetable.
 *
 * @param {{ phase: 'BEFORE' | 'RUNNING' | 'OVER', current: string | null, next: string | null, isAtStop: boolean, changesAt: string }} position
 * @param {(code: string) => string} nameOf the name of a station
 * @returns {{ stops: string, time: string }}
 */
export function describePosition(position, nameOf) {
  const { phase, current, next, isAtStop, changesAt } = position;
  const moment = formatMoment(changesAt);
  if (phase === 'BEFORE') {
    return {
      stops: 'The train has not left yet.',
      time: `Leaves on ${moment}`,
    };
  }
  if (phase === 'OVER') {
    return { stops: 'The journey is over.', time: `Arrived on ${moment}` };
  }

  return {
    stops: `Current stop: ${nameOf(current)}. Next stop: ${nameOf(next)}`,
    time: isAtStop
      ? `Leaves ${nameOf(current)} on ${moment}`
      : `Arrives at ${nameOf(next)} on ${moment}`,
  };
}
