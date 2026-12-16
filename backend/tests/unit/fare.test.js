const { calculateFare } = require('../../src/domain/fare');

const trains = require('../../../data/trains_updated.json');

const CLASS_RATES = [
  ['AC_B', 575],
  ['AC_S', 385],
  ['SNIGDHA', 320],
  ['F_BERTH', 335],
  ['F_SEAT', 225],
  ['F_CHAIR', 205],
  ['S_CHAIR', 165],
  ['SHOVAN', 135],
];

/** The price in taka. Train 701 is the default: 260 km from start to end. */
const taka = (journey) =>
  calculateFare({ km: 260, routeKm: 260, classCode: 'SHOVAN', ...journey })
    .totalPaisa / 100;

describe('calculateFare (R9, BR-23, BR-24)', () => {
  it.each(CLASS_RATES)('%s costs %i paisa per km', (classCode, rate) => {
    const { basePaisa } = calculateFare({
      km: 100,
      routeKm: 100,
      classCode,
    });

    expect(basePaisa).toBe(rate * 100);
  });

  it.each([
    ['SHOVAN', 371],
    ['SNIGDHA', 852],
    ['AC_S', 1021],
  ])('train 701, whole route, %s: %i taka', (classCode, price) => {
    expect(taka({ classCode })).toBe(price);
  });

  describe('a standing ticket: 50%, at least 60 and at most 120 taka (R9.6)', () => {
    it.each([
      // 351 taka for a seat, so 176 -> 120, and + 20
      ['never above the maximum', { km: 260, routeKm: 260 }, 140],
      // 100 km x 1.35 = 135, and half of it is 67.5 -> 68
      ['half of the fare, rounded up', { km: 100, routeKm: 100 }, 88],
      // 10 km x 1.35 = 13.5, and half of it is 6.75 -> 7 -> 60
      ['never below the minimum', { km: 10, routeKm: 10 }, 80],
      // 135 + 20% = 162, and half of it is 81
      ['on a holiday train', { km: 100, routeKm: 100, isHoliday: true }, 101],
      ['without + 20 at the counter', { channel: 'COUNTER' }, 120],
    ])('%s', (name, journey, price) => {
      expect(taka({ isStanding: true, ...journey })).toBe(price);
    });
  });

  describe('a seat in an XTRA coach (R9.3, R25.2, BR-43)', () => {
    it.each([
      // 260 km: rate x 260, + 20% or 30%, rounded up, + 20
      ['SHOVAN', 442],
      ['S_CHAIR', 535],
      ['AC_B', 1964],
      ['AC_S', 1322],
      ['SNIGDHA', 1102],
      ['F_BERTH', 1153],
      ['F_SEAT', 781],
      ['F_CHAIR', 713],
    ])('%s costs %i taka on train 701', (classCode, price) => {
      expect(taka({ classCode, isExtra: true })).toBe(price);
    });

    it('adds the surcharge to the minimum, and rounds only once (BR-24)', () => {
      // 60% of 300 km = 180 km x 1.35 = 243, + 20% = 291.6
      expect(taka({ km: 15, routeKm: 300, isExtra: true })).toBe(292 + 20);
      // 1 km x 1.35 = 1.35 x 1.2 = 1.62. Rounding twice would give 3.
      expect(taka({ km: 1, routeKm: 1, isExtra: true })).toBe(2 + 20);
    });
  });

  it('shows the parts of the price', () => {
    expect(
      calculateFare({ km: 260, routeKm: 260, classCode: 'SHOVAN' }),
    ).toEqual({
      basePaisa: 35_100,
      serviceChargePaisa: 2_000,
      totalPaisa: 37_100,
    });
  });

  describe('at least 60% of the route (R9.2)', () => {
    it('a journey of 15 km on a route of 300 km pays for 180 km', () => {
      // 180 x 1.35 = 243
      expect(taka({ km: 15, routeKm: 300 })).toBe(243 + 20);
    });

    it.each([
      ['1 km less', 179, 263],
      ['exactly 60%', 180, 263],
      ['1 km more', 181, 265],
    ])('%s', (_, km, price) => {
      expect(taka({ km, routeKm: 300 })).toBe(price);
    });

    it('counts a part of a km exactly', () => {
      // 60% of 149 km is 89.4 km. 89.4 x 5.75 = 514.05, so 515.
      expect(taka({ km: 10, routeKm: 149, classCode: 'AC_B' })).toBe(535);
    });
  });

  it('does not round up a price that is already whole', () => {
    // 180 x 1.35 is exactly 243. With decimals, a computer gets 243.00000000000003.
    expect(taka({ km: 180, routeKm: 242 })).toBe(243 + 20);
  });

  it('is right for every journey of every train', () => {
    const wrong = [];

    for (const { number, stops } of trains) {
      const routeKm = stops.at(-1).km;
      for (const [index, from] of stops.entries()) {
        for (const to of stops.slice(index + 1)) {
          const km = to.km - from.km;
          for (const [classCode, rate] of CLASS_RATES) {
            // BigInt: whole numbers without any rounding.
            const hundredKm = BigInt(Math.max(km * 100, routeKm * 60));
            const base = (hundredKm * BigInt(rate) + 9_999n) / 10_000n;
            const price = taka({ km, routeKm, classCode });
            if (BigInt(price) !== base + 20n) {
              wrong.push(
                `${number} ${from.station}-${to.station} ${classCode}`,
              );
            }
          }
        }
      }
    }

    expect(wrong).toEqual([]);
  });

  it('refuses an unknown class', () => {
    expect(() => taka({ classCode: 'VIP' })).toThrow('VIP');
  });
});
