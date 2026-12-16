const { toMoment } = require('./serviceDate');

/**
 * Where a train is now. We have no GPS, so the timetable says it.
 *
 * @typedef {object} TrainPosition
 * @property {'BEFORE' | 'RUNNING' | 'OVER'} phase
 * @property {number | null} current the last stop that the train has reached. null before the start
 * @property {number | null} next null after the end
 * @property {boolean} isAtStop true while it stands at the current stop
 * @property {Date} changesAt when it leaves the current stop, or arrives at the next one. After the end: when it arrived
 * @property {number} seatsFrom from this stop on, the TTE can give away a seat
 */

/**
 * Calculates where the train is, from the times of its stops.
 *
 * WHY seatsFrom is the next stop on the way: between two stops, the old passenger may
 * still sit there. At a stop, the seat is free from this stop on.
 *
 * @example
 * // Train 703 at 16:00. It left CGP (stop 0) at 15:00, and is in FNN (1) at 16:20.
 * // { phase: 'RUNNING', current: 0, next: 1, isAtStop: false, seatsFrom: 1, ... }
 *
 * @param {{ serviceDate: Date, train: { stops: import('./journey').Stop[] } }} trip
 * @param {Date} now
 * @returns {TrainPosition}
 */
function getTrainPosition({ serviceDate, train: { stops } }, now) {
  // The last stop has no time to leave, and the first one no time to arrive. A day
  // offset of 1 means "on the next day", so trains at night are right too.
  const leavesAt = ({ departMin, departDayOffset }) =>
    toMoment(serviceDate, departMin, departDayOffset);
  const arrivesAt = ({ arriveMin, arriveDayOffset }) =>
    toMoment(serviceDate, arriveMin, arriveDayOffset);

  const last = stops.length - 1;
  if (now < leavesAt(stops[0])) {
    return {
      phase: 'BEFORE',
      current: null,
      next: 0,
      isAtStop: false,
      changesAt: leavesAt(stops[0]),
      seatsFrom: 0,
    };
  }
  if (now >= arrivesAt(stops[last])) {
    return {
      phase: 'OVER',
      current: last,
      next: null,
      isAtStop: true,
      changesAt: arrivesAt(stops[last]),
      seatsFrom: last,
    };
  }

  const current = stops.findLastIndex(
    (stop, index) => index === 0 || (index < last && arrivesAt(stop) <= now),
  );
  const isAtStop = now < leavesAt(stops[current]);

  return {
    phase: 'RUNNING',
    current,
    next: current + 1,
    isAtStop,
    changesAt: isAtStop
      ? leavesAt(stops[current])
      : arrivesAt(stops[current + 1]),
    seatsFrom: isAtStop ? current : current + 1,
  };
}

/**
 * Is this passenger on the train now? At the station where they get off, the
 * journey is over.
 *
 * @param {{ fromStopIndex: number, toStopIndex: number }} booking
 * @param {TrainPosition} position
 * @returns {boolean}
 */
function isOnTrain({ fromStopIndex, toStopIndex }, { phase, current }) {
  return (
    phase === 'RUNNING' && fromStopIndex <= current && current < toStopIndex
  );
}

/**
 * Can this passenger still get a seat? Not when they get off at the next stop.
 *
 * @param {{ fromStopIndex: number, toStopIndex: number }} booking
 * @param {TrainPosition} position
 * @returns {boolean}
 */
function canGetSeat(booking, position) {
  return (
    isOnTrain(booking, position) && position.seatsFrom < booking.toStopIndex
  );
}

module.exports = { canGetSeat, getTrainPosition, isOnTrain };
