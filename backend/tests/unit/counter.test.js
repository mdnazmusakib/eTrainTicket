const {
  describePassenger,
  getPassenger,
  maskEmail,
} = require('../../src/domain/bookingDetails');
const { calculateFare } = require('../../src/domain/fare');
const { toPersonKey } = require('../../src/domain/nid');
const { getSalesPhase } = require('../../src/domain/salesWindow');

describe('the ticket counter: pure rules (BR-06, BR-08)', () => {
  it.each([
    ['1234567890', '1234567890'],
    ['1234567890123', '1234567890123'],
    // 1990 is the year of birth. The rest is the old number of the same person.
    ['19901234567890123', '1234567890123'],
  ])('NID %s counts for %s', (nid, key) => {
    expect(toPersonKey(nid)).toBe(key);
  });

  it('takes the 20 taka only from online users', () => {
    const journey = { km: 260, routeKm: 260, classCode: 'SHOVAN' };

    expect(calculateFare(journey).totalPaisa).toBe(37_100);
    expect(calculateFare({ ...journey, channel: 'COUNTER' })).toEqual({
      basePaisa: 35_100,
      serviceChargePaisa: 0,
      totalPaisa: 35_100,
    });
  });

  it('the counter sells until the train leaves', () => {
    const departureAt = new Date('2026-12-15T01:00:00Z');
    const trip = { departureAt, boardingAt: departureAt, isCancelled: false };
    const lastMoment = new Date(departureAt.getTime() - 1);

    expect(getSalesPhase(trip, lastMoment)).toBe('CLOSED');
    expect(getSalesPhase(trip, lastMoment, 'COUNTER')).toBe('OPEN');
    expect(getSalesPhase(trip, departureAt, 'COUNTER')).toBe('CLOSED');
  });

  it('shows a customer without an account, and hides the numbers', () => {
    const passenger = getPassenger({
      user: null,
      customerName: 'Salma Khatun',
      customerNid: '1234567890',
      customerPhone: '01712345678',
    });

    expect(describePassenger(passenger)).toEqual({
      name: 'Salma Khatun',
      nid: '******7890',
      phone: '*******5678',
    });
    expect(maskEmail('rahim@example.com')).toBe('r***@example.com');
  });
});
