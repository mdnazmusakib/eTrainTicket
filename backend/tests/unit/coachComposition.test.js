const { buildCoaches } = require('../../src/domain/coachComposition');

const DAY_COUNTS = {
  SHOVAN: 6,
  S_CHAIR: 4,
  F_SEAT: 2,
  F_CHAIR: 2,
  SNIGDHA: 3,
  AC_S: 2,
};

function countByClass(coaches) {
  const counts = {};
  for (const { classCode } of coaches) {
    counts[classCode] = (counts[classCode] ?? 0) + 1;
  }
  return counts;
}

describe('buildCoaches (BR-42, R24)', () => {
  const day = buildCoaches(false);
  const night = buildCoaches(true);

  it.each([
    ['day', day, 19, 981],
    ['night', night, 21, 1021],
  ])(
    'a %s train has the right coaches and seats',
    (_name, coaches, coachCount, seats) => {
      expect(coaches).toHaveLength(coachCount);
      expect(coaches.reduce((sum, coach) => sum + coach.seatCount, 0)).toBe(
        seats,
      );
    },
  );

  it('a day train has every class except berths', () => {
    expect(countByClass(day)).toEqual(DAY_COUNTS);
  });

  it('a night train also has one coach of each berth class (R6.2)', () => {
    expect(countByClass(night)).toEqual({ ...DAY_COUNTS, AC_B: 1, F_BERTH: 1 });
  });

  it('gives codes in order, with the berths last', () => {
    expect(night.map(({ code, classCode }) => `${code} ${classCode}`)).toEqual([
      'KA SHOVAN',
      'KHA SHOVAN',
      'GA SHOVAN',
      'GHA SHOVAN',
      'UMA SHOVAN',
      'CHA SHOVAN',
      'SCHA S_CHAIR',
      'JA S_CHAIR',
      'JHA S_CHAIR',
      'NEO S_CHAIR',
      'TA F_SEAT',
      'THA F_SEAT',
      'DA F_CHAIR',
      'DHA F_CHAIR',
      'PA SNIGDHA',
      'PHA SNIGDHA',
      'BA SNIGDHA',
      'BHA AC_S',
      'MA AC_S',
      'RA AC_B',
      'LA F_BERTH',
    ]);
    expect(night.map(({ position }) => position)).toEqual(
      Array.from({ length: 21 }, (_, index) => index + 1),
    );
  });

  it('gives a class the same codes on day and night trains', () => {
    expect(night.slice(0, 19)).toEqual(day);
  });
});
