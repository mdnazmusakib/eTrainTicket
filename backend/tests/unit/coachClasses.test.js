const {
  COACH_CLASSES,
  getCoachClass,
} = require('../../src/domain/coachClasses');

describe('coach classes (R6.1)', () => {
  it.each([
    ['AC_B', 'AC Berth', true, true],
    ['AC_S', 'AC Seat', true, false],
    ['SNIGDHA', 'Snigdha', true, false],
    ['F_BERTH', 'First Berth', false, true],
    ['F_CHAIR', 'First Chair', false, false],
    ['F_SEAT', 'First Seat', false, false],
    ['S_CHAIR', 'Shovan Chair', false, false],
    ['SHOVAN', 'Shovan', false, false],
  ])(
    '%s is "%s" (air-conditioned: %s, berths: %s)',
    (code, displayName, isAirConditioned, hasBerths) => {
      expect(getCoachClass(code)).toEqual({
        displayName,
        description: expect.stringMatching(/\.$/),
        isAirConditioned,
        hasBerths,
      });
    },
  );

  it('has exactly 8 classes', () => {
    expect(Object.keys(COACH_CLASSES)).toHaveLength(8);
  });

  it.each(['VIP', 'shovan', '', undefined, 'toString'])(
    'refuses the unknown class %p',
    (code) => {
      expect(() => getCoachClass(code)).toThrow('Unknown coach class');
    },
  );
});
