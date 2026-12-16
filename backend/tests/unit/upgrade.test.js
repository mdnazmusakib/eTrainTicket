const { getTimetablePosition } = require('../../src/domain/upgrade');

const HOUR = 60;
/** Leaves at 23:00, stops from 00:30 to 00:40 on the next day, ends at 02:00. */
const NIGHT_TRAIN = {
  serviceDate: new Date('2026-12-16'),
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
};
const at = (text) => new Date(`2026-12-${text}:00+06:00`);

describe('getTimetablePosition: where the train should be now', () => {
  it.each([
    ['16T22:59', 'BEFORE', 0, '16T23:00'],
    ['16T23:00', 'BETWEEN', 0, '17T00:30'],
    ['17T00:29', 'BETWEEN', 0, '17T00:30'],
    ['17T00:30', 'AT', 1, '17T00:40'],
    ['17T00:40', 'BETWEEN', 1, '17T02:00'],
    ['17T02:00', 'OVER', 2, '17T02:00'],
    ['18T12:00', 'OVER', 2, '17T02:00'],
  ])('at %s: %s, stop %i', (now, phase, stopIndex, time) => {
    expect(getTimetablePosition(NIGHT_TRAIN, at(now))).toEqual({
      phase,
      stopIndex,
      time: at(time),
    });
  });
});
