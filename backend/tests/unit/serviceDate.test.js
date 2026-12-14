const {
  addDays,
  runsOnDate,
  toDepartureMoment,
  toServiceDate,
} = require('../../src/domain/serviceDate');

const date = (text) => new Date(`${text}T00:00:00Z`);

describe('toServiceDate', () => {
  it.each([
    [
      '2026-12-14T17:59:59.999Z',
      '2026-12-14',
      'one moment before midnight in Dhaka',
    ],
    ['2026-12-14T18:00:00Z', '2026-12-15', 'exactly midnight in Dhaka'],
    [
      '2026-12-31T20:00:00Z',
      '2027-01-01',
      'new year in Dhaka, old year in UTC',
    ],
  ])('%s is %s (%s)', (moment, expected) => {
    expect(toServiceDate(new Date(moment))).toEqual(date(expected));
  });
});

describe('addDays', () => {
  it.each([
    ['2026-12-14', 0, '2026-12-14'],
    ['2026-12-25', 10, '2027-01-04'],
    ['2028-02-28', 1, '2028-02-29'],
  ])('%s + %i days = %s', (start, days, expected) => {
    expect(addDays(date(start), days)).toEqual(date(expected));
  });
});

describe('runsOnDate (R2.2)', () => {
  // 13 December 2026 is a Sunday.
  it.each([
    [0, '2026-12-13', false],
    [0, '2026-12-14', true],
    [1, '2026-12-14', false],
    [6, '2026-12-19', false],
    [null, '2026-12-13', true],
  ])('off day %s, date %s -> %s', (offDay, day, expected) => {
    expect(runsOnDate(offDay, date(day))).toBe(expected);
  });
});

describe('toDepartureMoment', () => {
  it.each([
    [420, '2026-12-14T01:00:00Z', '07:00 in Dhaka is 01:00 UTC'],
    [
      120,
      '2026-12-13T20:00:00Z',
      '02:00 in Dhaka is still the day before in UTC',
    ],
    [1439, '2026-12-14T17:59:00Z', '23:59 in Dhaka'],
  ])('minute %i of 14 December is %s (%s)', (departMin, expected) => {
    expect(toDepartureMoment(date('2026-12-14'), departMin)).toEqual(
      new Date(expected),
    );
  });
});
