const NIGHT_STARTS_AT = 20 * 60; // 20:00 itself counts as night.
const NIGHT_ENDS_AT = 5 * 60; // 05:00 itself does not.

/**
 * Decides whether a train is a night train (BR-16): it has a time on the next
 * day, or it departs its origin from 20:00 up to, but not including, 05:00.
 *
 * @param {{ arriveDayOffset: number | null, departMin: number | null, departDayOffset: number | null }[]} stops
 *   the train's stops in route order
 * @returns {boolean}
 */
function isNightTrain(stops) {
  const runsIntoNextDay = stops.some(
    (stop) => stop.arriveDayOffset === 1 || stop.departDayOffset === 1,
  );
  const originDepartMin = stops[0].departMin;

  // WHY || and not &&: the night crosses midnight, so it is two pieces of the
  // clock, 20:00-24:00 and 00:00-05:00. No time is in both.
  return (
    runsIntoNextDay ||
    originDepartMin >= NIGHT_STARTS_AT ||
    originDepartMin < NIGHT_ENDS_AT
  );
}

/**
 * Says whether a saved train runs as a night train. The organizer's choice wins
 * over the calculated value (BR-16).
 *
 * @param {{ isNightComputed: boolean, isNightOverride: boolean | null }} train
 * @returns {boolean}
 */
function runsAsNightTrain(train) {
  // WHY ?? and not ||: false is a real choice ("not a night train"). Only null
  // means that the organizer has not decided.
  return train.isNightOverride ?? train.isNightComputed;
}

module.exports = { isNightTrain, runsAsNightTrain };
