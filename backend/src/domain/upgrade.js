const { toMoment } = require('./serviceDate');

/**
 * Is this passenger on the train now? At the station where they get off, the
 * journey is over.
 *
 * @param {{ fromStopIndex: number, toStopIndex: number }} booking
 * @param {number | null} currentStopIndex null = the train has not started
 * @returns {boolean}
 */
function isOnTrain({ fromStopIndex, toStopIndex }, currentStopIndex) {
  return (
    currentStopIndex !== null &&
    fromStopIndex <= currentStopIndex &&
    currentStopIndex < toStopIndex
  );
}

/**
 * When the train reaches a stop, by the timetable. For the first one, when it
 * leaves.
 *
 * @param {{ serviceDate: Date, stops: import('./journey').Stop[] }} trip
 * @param {number} stopIndex
 * @returns {Date}
 */
function getPlannedTime({ serviceDate, stops }, stopIndex) {
  const stop = stops[stopIndex];

  return stopIndex === 0
    ? toMoment(serviceDate, stop.departMin, stop.departDayOffset)
    : toMoment(serviceDate, stop.arriveMin, stop.arriveDayOffset);
}

/**
 * The next stop for the button of the TTE (R8.5). Only this one can be pressed, so
 * no station is forgotten.
 *
 * @param {{ serviceDate: Date, stops: import('./journey').Stop[], currentStopIndex: number | null }} trip
 * @returns {{ stopIndex: number, plannedAt: Date } | null} null at the last station.
 *   Stop 0 means "the train leaves its first station".
 */
function getNextStop(trip) {
  const stopIndex =
    trip.currentStopIndex === null ? 0 : trip.currentStopIndex + 1;

  return stopIndex < trip.stops.length
    ? { stopIndex, plannedAt: getPlannedTime(trip, stopIndex) }
    : null;
}

/**
 * Where the train should be now, by the timetable. It is only information for the
 * TTE. WHY it never moves the train: trains are late. Then somebody would pay for a
 * seat whose passenger is still sitting there (BR-22).
 *
 * @param {{ serviceDate: Date, stops: import('./journey').Stop[] }} trip
 * @param {Date} now
 * @returns {{ phase: 'BEFORE' | 'AT' | 'BETWEEN' | 'OVER', stopIndex: number, time: Date }}
 *   stopIndex = the last stop that it has reached. time = when the next thing
 *   happens: it leaves, or arrives. After the end: when it arrived.
 */
function getTimetablePosition(trip, now) {
  const last = trip.stops.length - 1;
  const stopIndex = trip.stops.findLastIndex(
    (_, index) => getPlannedTime(trip, index) <= now,
  );
  if (stopIndex === -1) {
    return { phase: 'BEFORE', stopIndex: 0, time: getPlannedTime(trip, 0) };
  }
  if (stopIndex === last) {
    return { phase: 'OVER', stopIndex, time: getPlannedTime(trip, last) };
  }
  const { departMin, departDayOffset } = trip.stops[stopIndex];
  const leavesAt = toMoment(trip.serviceDate, departMin, departDayOffset);

  return now < leavesAt
    ? { phase: 'AT', stopIndex, time: leavesAt }
    : {
        phase: 'BETWEEN',
        stopIndex,
        time: getPlannedTime(trip, stopIndex + 1),
      };
}

module.exports = {
  getNextStop,
  getPlannedTime,
  getTimetablePosition,
  isOnTrain,
};
