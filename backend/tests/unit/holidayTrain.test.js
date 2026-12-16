const { calculateFare } = require('../../src/domain/fare');
const { buildCoachList } = require('../../src/domain/coachComposition');
const {
  buildHolidayStops,
  getNextNumber,
  isHolidayNumber,
} = require('../../src/domain/holidayTrain');
const { parseStopTime, toStopInfo } = require('../../src/domain/stopTime');

/** @param {[string, string | null, string | null, number][]} rows station, arrival, departure, km */
const route = (rows) =>
  rows.map(([code, arrive, depart, km]) => {
    const read = (text) =>
      text ? parseStopTime(text) : { minutes: null, dayOffset: null };
    return {
      km,
      arriveMin: read(arrive).minutes,
      arriveDayOffset: read(arrive).dayOffset,
      departMin: read(depart).minutes,
      departDayOffset: read(depart).dayOffset,
      station: { code },
    };
  });
const show = (stops) =>
  stops
    .map(toStopInfo)
    .map(({ code, arrival, departure, km }) => [code, arrival, departure, km]);

const DAY_ROUTE = route([
  ['CGP', null, '07:00', 0],
  ['FNN', '08:30', '08:35', 90],
  ['DAC', '12:00', null, 260],
]);
const NIGHT_ROUTE = route([
  ['CGP', null, '23:30', 0],
  ['FNN', '23:58', '00:03+1', 90],
  ['DAC', '05:10+1', null, 260],
]);
const ALL = ['CGP', 'FNN', 'DAC'];

describe('buildHolidayStops (R2.3)', () => {
  it('moves all times together', () => {
    const stops = buildHolidayStops(DAY_ROUTE, {
      stationCodes: ALL,
      startMin: 9 * 60 + 15,
    });

    expect(show(stops)).toEqual([
      ['CGP', null, '09:15', 0],
      ['FNN', '10:45', '10:50', 90],
      ['DAC', '14:15', null, 260],
    ]);
  });

  it('a later start goes over midnight, and an earlier one comes back', () => {
    const late = buildHolidayStops(DAY_ROUTE, {
      stationCodes: ALL,
      startMin: 22 * 60 + 26,
    });
    expect(show(late)).toEqual([
      ['CGP', null, '22:26', 0],
      ['FNN', '23:56', '00:01+1', 90],
      ['DAC', '03:26+1', null, 260],
    ]);

    const early = buildHolidayStops(NIGHT_ROUTE, {
      stationCodes: ALL,
      startMin: 0,
    });
    expect(show(early)).toEqual([
      ['CGP', null, '00:00', 0],
      ['FNN', '00:28', '00:33', 90],
      ['DAC', '05:40', null, 260],
    ]);
  });

  it('without the first station, time and distance start at the next one', () => {
    const stops = buildHolidayStops(NIGHT_ROUTE, {
      // The order of the codes does not matter.
      stationCodes: ['DAC', 'FNN'],
      startMin: 10 * 60,
    });

    expect(show(stops)).toEqual([
      ['FNN', null, '10:00', 0],
      ['DAC', '15:07', null, 170],
    ]);
  });

  it('without the last and a middle station', () => {
    const toFeni = buildHolidayStops(DAY_ROUTE, {
      stationCodes: ['CGP', 'FNN'],
      startMin: 7 * 60,
    });
    expect(show(toFeni).at(-1)).toEqual(['FNN', '08:30', null, 90]);

    const direct = buildHolidayStops(DAY_ROUTE, {
      stationCodes: ['CGP', 'DAC'],
      startMin: 7 * 60,
    });
    expect(show(direct).at(-1)).toEqual(['DAC', '12:00', null, 260]);
  });
});

describe('numbers of holiday trains (BR-40)', () => {
  it('go from 901 to 999, and then there are no more', () => {
    expect(getNextNumber(null)).toBe(901);
    expect(getNextNumber(901)).toBe(902);
    expect(getNextNumber(998)).toBe(999);
    expect(getNextNumber(999)).toBeNull();
  });

  it('are only for holiday trains', () => {
    expect([900, 901, 999, 1000].map(isHolidayNumber)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
});

describe('the price of a holiday train (BR-43)', () => {
  const price = (change) =>
    calculateFare({ km: 260, routeKm: 260, classCode: 'SHOVAN', ...change })
      .totalPaisa / 100;

  it('is 20% or 30% higher, rounded once', () => {
    expect(price({ isHoliday: true })).toBe(442);
    expect(price({ isHoliday: true, classCode: 'SNIGDHA' })).toBe(1102);
    // 283 km x 1.35 = 382.05, + 20% = 458.46. Rounding twice would give 480.
    expect(price({ isHoliday: true, km: 283, routeKm: 283 })).toBe(479);
  });

  it('never adds it twice', () => {
    expect(price({ isHoliday: true, isExtra: true })).toBe(442);
  });
});

it('buildCoachList: the coaches of the chosen classes, always in the same order', () => {
  const coaches = buildCoachList([
    { classCode: 'SNIGDHA', count: 1 },
    { classCode: 'SHOVAN', count: 2 },
  ]);

  expect(coaches).toMatchObject([
    { classCode: 'SHOVAN', code: 'KA', position: 1, seatCount: 56 },
    { classCode: 'SHOVAN', code: 'KHA', position: 2 },
    { classCode: 'SNIGDHA', code: 'GA', position: 3, seatCount: 55 },
  ]);
});
