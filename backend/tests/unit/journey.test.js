const { findJourney, getSegments } = require('../../src/domain/journey');

const stop = (code, km, arrive, depart) => ({
  km,
  arriveMin: arrive?.[0] ?? null,
  arriveDayOffset: arrive?.[1] ?? null,
  departMin: depart?.[0] ?? null,
  departDayOffset: depart?.[1] ?? null,
  station: { code },
});

// A night train: 23:00, then 00:50 and 01:30 on the next day.
const NIGHT_TRIP = {
  serviceDate: new Date('2026-12-20T00:00:00Z'),
  stops: [
    stop('A', 0, null, [23 * 60, 0]),
    stop('B', 40, [50, 1], [52, 1]),
    stop('C', 100, [90, 1], null),
  ],
};

describe('journey', () => {
  it('finds the times at the stations of the passenger', () => {
    expect(findJourney(NIGHT_TRIP, 'B', 'C')).toEqual({
      // 00:52 and 01:30 on 21 December in Dhaka
      departureAt: new Date('2026-12-20T18:52:00Z'),
      arrivalAt: new Date('2026-12-20T19:30:00Z'),
      stopKms: [0, 40, 100],
      fromIndex: 1,
      toIndex: 2,
    });
  });

  it.each([
    ['the other direction', 'C', 'A'],
    ['an unknown start', 'X', 'C'],
    ['an unknown destination', 'A', 'X'],
    ['the same station', 'B', 'B'],
  ])('finds nothing for %s', (_, from, to) => {
    expect(findJourney(NIGHT_TRIP, from, to)).toBeNull();
  });

  it.each([
    ['the first part', 0, 1, [0]],
    ['a middle part', 1, 3, [1, 2]],
    ['the whole route', 0, 4, [0, 1, 2, 3]],
  ])('uses %s of the route (R8.1)', (_, fromIndex, toIndex, segments) => {
    expect(getSegments({ fromIndex, toIndex })).toEqual(segments);
  });
});
