const { toMoment } = require('./serviceDate');

/**
 * @typedef {object} Stop
 * @property {number} km
 * @property {number | null} arriveMin
 * @property {number | null} arriveDayOffset
 * @property {number | null} departMin
 * @property {number | null} departDayOffset
 * @property {{ code: string }} station
 */

/**
 * The way of a passenger in one trip.
 *
 * @typedef {object} Journey
 * @property {Date} departureAt when the train leaves the passenger's station
 * @property {Date} arrivalAt when it reaches the destination
 * @property {number[]} stopKms distance of every stop from the origin
 * @property {number} fromIndex position of the boarding station on the route
 * @property {number} toIndex position of the destination
 */

/**
 * @param {{ serviceDate: Date, stops: Stop[] }} trip stops in route order
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {Journey}
 */
function describeJourney({ serviceDate, stops }, fromIndex, toIndex) {
  const [boarding, arrival] = [stops[fromIndex], stops[toIndex]];

  return {
    departureAt: toMoment(
      serviceDate,
      boarding.departMin,
      boarding.departDayOffset,
    ),
    arrivalAt: toMoment(
      serviceDate,
      arrival.arriveMin,
      arrival.arriveDayOffset,
    ),
    stopKms: stops.map(({ km }) => km),
    fromIndex,
    toIndex,
  };
}

/**
 * Finds the journey between two stations of one trip.
 *
 * @param {{ serviceDate: Date, stops: Stop[] }} trip
 * @param {string} from station code
 * @param {string} to
 * @returns {Journey | null} null when the train does not go from A to B
 */
function findJourney(trip, from, to) {
  const indexOf = (code) =>
    trip.stops.findIndex(({ station }) => station.code === code);
  const [fromIndex, toIndex] = [indexOf(from), indexOf(to)];

  // Also refuses the other direction.
  if (fromIndex === -1 || fromIndex >= toIndex) {
    return null;
  }
  return describeJourney(trip, fromIndex, toIndex);
}

/**
 * The parts of the route that a journey uses (R8.1). Part 0 is the way from the
 * origin to the next stop. Two journeys can share a seat when they have no part
 * in common.
 *
 * @example getSegments({ fromIndex: 1, toIndex: 3 }) // [1, 2]
 *
 * @param {{ fromIndex: number, toIndex: number }} journey
 * @returns {number[]}
 */
function getSegments({ fromIndex, toIndex }) {
  return Array.from(
    { length: toIndex - fromIndex },
    (_, index) => fromIndex + index,
  );
}

module.exports = { describeJourney, findJourney, getSegments };
