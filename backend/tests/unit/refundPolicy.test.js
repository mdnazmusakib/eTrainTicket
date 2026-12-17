const { getCancellation } = require('../../src/domain/refundPolicy');

const HOUR = 60 * 60_000;
const DEPARTURE = new Date('2026-12-20T01:00:00Z');
const SERVICE_CHARGE = 2_000;

/** The booking of a SHOVAN ticket, CGP to DAC: 351 + 20 taka. */
const createBooking = ({
  classCode = 'SHOVAN',
  isExtra = false,
  fares = [35_100],
  specialOccasion = false,
  cancelledAt = null,
} = {}) => ({
  classCode,
  isExtra,
  trip: { departureAt: DEPARTURE, specialOccasion, cancelledAt },
  seats: fares.map((basePaisa) => ({
    basePaisa,
    serviceChargePaisa: SERVICE_CHARGE,
  })),
});
/** @param {number} ms before the departure */
const cancelBefore = (ms, change) =>
  getCancellation(createBooking(change), new Date(DEPARTURE.getTime() - ms));

describe('getCancellation (R22.1 to R22.7, BR-38)', () => {
  it.each([
    // hours, percent, deduction, refund
    [200, 10, 3_510, 31_590],
    [48, 10, 3_510, 31_590],
    [24, 25, 8_775, 26_325],
    [12, 50, 17_550, 17_550],
    [6, 75, 26_325, 8_775],
  ])(
    'takes the cheaper row at exactly %i hours: %i percent',
    (hours, percent, deductionPaisa, refundPaisa) => {
      expect(cancelBefore(hours * HOUR)).toMatchObject({
        phase: 'OPEN',
        percent,
        deductionPaisa,
        refundPaisa,
        serviceChargePaisa: SERVICE_CHARGE,
      });
    },
  );

  it.each([
    [48, 25],
    [24, 50],
    [12, 75],
  ])('takes the next row 1 millisecond after %i hours', (hours, percent) => {
    expect(cancelBefore(hours * HOUR + 1).percent).toBeLessThan(percent);
    expect(cancelBefore(hours * HOUR - 1).percent).toBe(percent);
  });

  it.each([
    ['1 millisecond below 6 hours', 6 * HOUR - 1],
    ['at the departure', 0],
    ['after the departure', -HOUR],
  ])('is too late %s (R22.5)', (name, ms) => {
    const result = cancelBefore(ms);

    expect(result.phase).toBe('TOO_LATE');
    expect(result.refundPaisa).toBeUndefined();
  });

  it.each([
    ['AC_B', 4_000],
    ['AC_S', 4_000],
    ['SNIGDHA', 4_000],
    ['F_BERTH', 3_000],
    ['F_SEAT', 3_000],
    ['F_CHAIR', 3_000],
    ['S_CHAIR', 2_500],
    ['SHOVAN', 2_500],
  ])('keeps at least the minimum of %s (R22.1)', (classCode, minimum) => {
    // 10% of 100 taka is only 10 taka.
    const { deductionPaisa } = cancelBefore(72 * HOUR, {
      classCode,
      fares: [10_000],
    });

    expect(deductionPaisa).toBe(minimum);
  });

  it.each([
    [24, 10_000],
    [12, 7_000],
    [6, 5_000],
  ])(
    'keeps at least 40 taka in every later row, %i hours (R22.2 to R22.4)',
    (hours, fare) => {
      const { deductionPaisa } = cancelBefore(hours * HOUR, { fares: [fare] });

      expect(deductionPaisa).toBe(4_000);
    },
  );

  it('never keeps more than the fare (BR-38)', () => {
    expect(cancelBefore(6 * HOUR, { fares: [3_000] })).toMatchObject({
      deductionPaisa: 3_000,
      refundPaisa: 0,
    });
  });

  it('counts the minimum for each seat, and never gives the service charge back (R22.7)', () => {
    expect(
      cancelBefore(72 * HOUR, { fares: [10_000, 10_000, 35_100] }),
    ).toMatchObject({
      deductionPaisa: 2_500 + 2_500 + 3_510,
      refundPaisa: 7_500 + 7_500 + 31_590,
      serviceChargePaisa: 3 * SERVICE_CHARGE,
    });
  });

  it.each([
    [72, 48],
    [47, 24],
    [13, 12],
    [7, 6],
  ])(
    'says until when the amount is valid: %i hours before, until %i',
    (hours, until) => {
      const { validUntil } = cancelBefore(hours * HOUR);

      expect(validUntil).toEqual(new Date(DEPARTURE.getTime() - until * HOUR));
    },
  );

  it('gives no refund on a special occasion, also 10 days before (R22.10)', () => {
    const result = cancelBefore(240 * HOUR, { specialOccasion: true });

    expect(result.phase).toBe('NO_REFUNDS');
    expect(result.refundPaisa).toBeUndefined();
  });

  it('gives no refund for a seat in an XTRA coach (BR-40)', () => {
    expect(cancelBefore(240 * HOUR, { isExtra: true }).phase).toBe(
      'NO_REFUNDS',
    );
  });

  it('offers no cancellation with a deduction when the railway has cancelled the trip (R22.11)', () => {
    expect(
      cancelBefore(48 * HOUR, {
        cancelledAt: DEPARTURE,
        specialOccasion: true,
      }),
    ).toEqual({ phase: 'TRIP_CANCELLED' });
  });
});
