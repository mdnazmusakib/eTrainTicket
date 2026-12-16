const {
  canGetSeat,
  getTrainPosition,
  isOnTrain,
} = require('../../src/domain/trainPosition');

const HOUR = 60;
/** Leaves at 23:00, stops from 00:30 to 00:40 on the next day, ends at 02:00. */
const NIGHT_TRAIN = {
  serviceDate: new Date('2026-12-16'),
  train: {
    stops: [
      { departMin: 23 * HOUR, departDayOffset: 0 },
      {
        arriveMin: 30,
        arriveDayOffset: 1,
        departMin: 40,
        departDayOffset: 1,
      },
      { arriveMin: 2 * HOUR, arriveDayOffset: 1 },
    ],
  },
};
const at = (text) => new Date(`2026-12-${text}:00+06:00`);
const positionAt = (text) => getTrainPosition(NIGHT_TRAIN, at(text));

describe('where a train is, by the timetable (R8.5)', () => {
  it.each([
    // now, phase, current, next, isAtStop, changesAt, seatsFrom
    ['16T22:59', 'BEFORE', null, 0, false, '16T23:00', 0],
    ['16T23:00', 'RUNNING', 0, 1, false, '17T00:30', 1],
    ['17T00:29', 'RUNNING', 0, 1, false, '17T00:30', 1],
    ['17T00:30', 'RUNNING', 1, 2, true, '17T00:40', 1],
    ['17T00:39', 'RUNNING', 1, 2, true, '17T00:40', 1],
    ['17T00:40', 'RUNNING', 1, 2, false, '17T02:00', 2],
    ['17T02:00', 'OVER', 2, null, true, '17T02:00', 2],
    ['18T12:00', 'OVER', 2, null, true, '17T02:00', 2],
  ])(
    'at %s: %s, current %s, next %s',
    (now, phase, current, next, isAtStop, changesAt, seatsFrom) => {
      expect(positionAt(now)).toEqual({
        phase,
        current,
        next,
        isAtStop,
        changesAt: at(changesAt),
        seatsFrom,
      });
    },
  );

  it.each([
    // The journey, now, is on the train, can get a seat
    ['whole way, before the start', 0, 2, '16T22:59', false, false],
    ['whole way, on the first part', 0, 2, '16T23:00', true, true],
    ['whole way, at the stop', 0, 2, '17T00:30', true, true],
    ['whole way, on the last part', 0, 2, '17T00:40', true, false],
    ['whole way, after the end', 0, 2, '17T02:00', false, false],
    ['gets off at the next stop', 0, 1, '16T23:00', true, false],
    ['has got off', 0, 1, '17T00:30', false, false],
    ['gets on at the next stop', 1, 2, '17T00:29', false, false],
    ['gets on now', 1, 2, '17T00:30', true, true],
  ])('%s', (_, fromStopIndex, toStopIndex, now, onTrain, seat) => {
    const booking = { fromStopIndex, toStopIndex };

    expect(isOnTrain(booking, positionAt(now))).toBe(onTrain);
    expect(canGetSeat(booking, positionAt(now))).toBe(seat);
  });
});
