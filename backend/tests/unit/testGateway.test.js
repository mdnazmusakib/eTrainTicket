const { createTestGateway } = require('../../src/adapters/payment/testGateway');

const MINUTE = 60_000;
const TRAN_ID = 'abc';

describe('our test payment page (R10.1)', () => {
  let time;
  let gateway;
  const resultOf = async () =>
    (await gateway.findResult({ tranId: TRAN_ID })).status;

  beforeEach(async () => {
    time = new Date('2026-12-14T06:00:00Z').getTime();
    gateway = createTestGateway({
      now: () => new Date(time),
      isProduction: false,
    });
    await gateway.createSession({
      tranId: TRAN_ID,
      amountPaisa: 40_300,
      closesAt: new Date(time + 9 * MINUTE),
      returnUrl: '/bookings/1',
    });
  });

  it('refuses to run in production', () => {
    expect(() =>
      createTestGateway({ now: () => new Date(), isProduction: true }),
    ).toThrow('production');
  });

  it.each([
    ['PAY', 'PAID'],
    ['FAIL', 'FAILED'],
    ['CANCEL', 'CANCELLED'],
  ])('after %s, the result is %s', async (action, status) => {
    expect(await resultOf()).toBe('NOT_TRIED');

    expect(gateway.finish(TRAN_ID, action)).toBe('/bookings/1');

    expect(await gateway.findResult({ tranId: TRAN_ID })).toMatchObject({
      status,
      tranId: TRAN_ID,
      amountPaisa: 40_300,
      currency: 'BDT',
    });
  });

  it('keeps the first result, also after a second click', async () => {
    gateway.finish(TRAN_ID, 'PAY');
    const { valId } = await gateway.findResult({ tranId: TRAN_ID });

    expect(gateway.finish(TRAN_ID, 'CANCEL')).toBe('/bookings/1');

    expect(await gateway.findResult({ tranId: TRAN_ID })).toMatchObject({
      status: 'PAID',
      valId,
    });
  });

  it('can tell us 2 minutes late that somebody has paid', async () => {
    gateway.finish(TRAN_ID, 'PAY_SLOWLY');

    time += 2 * MINUTE - 1;
    expect(await resultOf()).toBe('PENDING');
    time += 1;
    expect(await resultOf()).toBe('PAID');
  });

  it('closes at the exact end, and then nobody can pay', async () => {
    time += 9 * MINUTE - 1;
    expect(gateway.getPage(TRAN_ID)).toMatchObject({
      status: 'PENDING',
      remainingMs: 1,
    });
    time += 1;

    gateway.finish(TRAN_ID, 'PAY');

    expect(await resultOf()).toBe('CANCELLED');
    expect(gateway.getPage(TRAN_ID).remainingMs).toBe(0);
  });

  it('does not know other payments, for example after a restart', async () => {
    expect(gateway.getPage('other')).toBeNull();
    expect(gateway.finish('other', 'PAY')).toBeNull();
    expect(await gateway.findResult('other')).toMatchObject({
      status: 'CANCELLED',
    });
  });
});
