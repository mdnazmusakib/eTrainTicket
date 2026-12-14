const { DEFAULT_COACHES } = require('../../src/config/business');
const { buildCoachGrid } = require('../../src/domain/seatLayouts');
const { calculateQuotas } = require('../../src/domain/quota');

const trains = require('../../../data/trains_updated.json');

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

describe('calculateQuotas (R7.3, R7.4, BR-18, BR-19)', () => {
  it('gives a station twice as far twice as many seats', () => {
    expect(calculateQuotas([0, 50, 80, 100], 30)).toEqual([20, 10, 0, 0]);
  });

  it('gives the seats that are left over to the origin', () => {
    // 10 x 100/150 = 6.67 and 10 x 50/150 = 3.33
    expect(calculateQuotas([0, 50, 100], 10)).toEqual([7, 3, 0]);
  });

  it.each([
    ['exactly 65%: gets seats', 65, true],
    ['more than 65%: gets none', 66, false],
  ])('a station at %s', (_, km, hasSeats) => {
    expect(calculateQuotas([0, km, 100], 100)[1] > 0).toBe(hasSeats);
  });

  it('gives a direct train all seats at its origin', () => {
    expect(calculateQuotas([0, 260], 336)).toEqual([336, 0]);
  });

  it('never loses or invents a seat, on any train in any class', () => {
    for (const { stops } of trains) {
      const stopKms = stops.map(({ km }) => km);
      for (const { classCode, count } of DEFAULT_COACHES) {
        const seatCount = count * buildCoachGrid(classCode).seatCount;
        const quotas = calculateQuotas(stopKms, seatCount);

        expect(sum(quotas)).toBe(seatCount);
        expect(Math.min(...quotas)).toBeGreaterThanOrEqual(0);
        expect(quotas.at(-1)).toBe(0);
        // The document: the farthest station gets the most.
        expect(quotas[0]).toBe(Math.max(...quotas));
      }
    }
  });
});
