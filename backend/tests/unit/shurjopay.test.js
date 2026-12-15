const { inspect } = require('node:util');

const {
  createShurjopayGateway,
} = require('../../src/adapters/payment/shurjopay');
const { MERCHANT, startFakeShurjopay } = require('../helpers/fakeShurjopay');

const TRAN_ID = '0123456789abcdef01234567';
const SESSION = {
  tranId: TRAN_ID,
  amountPaisa: 91_650,
  closesAt: new Date('2026-12-14T06:09:00Z'),
  returnUrl: '/bookings/9?payment=return',
  customer: {
    name: 'Rahim Uddin',
    email: 'rahim@example.com',
    phone: '01711111111',
    ip: '203.0.113.7',
  },
  productName: 'Train ticket: Turna Express (741), seats: 1',
};

describe('the adapter for shurjoPay (R10.1, R10.4)', () => {
  let fake;
  let gateway;
  const createGateway = (change) =>
    createShurjopayGateway({
      baseUrl: fake.url,
      ...MERCHANT,
      websiteUrl: 'http://localhost:5173',
      ...change,
    });

  beforeEach(async () => {
    fake = await startFakeShurjopay();
    gateway = createGateway();
  });
  afterEach(() => fake.close());

  it('sends what the documentation asks for, and returns the page', async () => {
    const { url, reference } = await gateway.createSession(SESSION);

    expect(url).toContain(`${fake.url}/spaycheckout/`);
    expect(reference).toBe('FAK0000000000001');
    const back = `http://localhost:5173/api/payments/${TRAN_ID}/return`;
    expect(fake.sessions).toEqual([
      {
        prefix: 'FAK',
        token: 'fake-token',
        store_id: 1,
        return_url: `${back}/success`,
        cancel_url: `${back}/cancelled`,
        order_id: TRAN_ID,
        amount: 916.5,
        currency: 'BDT',
        customer_name: 'Rahim Uddin',
        customer_email: 'rahim@example.com',
        customer_phone: '01711111111',
        customer_address: 'Online ticket',
        customer_city: 'Dhaka',
        customer_country: 'Bangladesh',
        client_ip: '203.0.113.7',
        value1: SESSION.productName,
      },
    ]);
  });

  describe('findResult', () => {
    const find = async (code, change) => {
      const { reference } = await gateway.createSession(SESSION);
      if (code) fake.finish(TRAN_ID, code, change);
      return gateway.findResult({ tranId: TRAN_ID, reference });
    };

    it('finds the money', async () => {
      expect(await find('1000')).toEqual({
        status: 'PAID',
        tranId: TRAN_ID,
        valId: 'FAK0000000000001',
        amountPaisa: 91_650,
        currency: 'BDT',
        isRisky: false,
      });
    });

    it('says NOT_TRIED when the user has not paid yet', async () => {
      expect(await find()).toEqual({ status: 'NOT_TRIED' });
    });

    it.each([
      ['1001', 'FAILED'],
      // The documentation says 1002, the sandbox says 1061.
      ['1002', 'CANCELLED'],
      ['1061', 'CANCELLED'],
      ['9999', 'PENDING'],
    ])(
      'understands code %s as %s, also with a received amount',
      async (code, expected) => {
        expect(await find(code)).toEqual({ status: expected });
      },
    );

    it('passes on the amount and the number that shurjoPay knows', async () => {
      expect(
        await find('1000', {
          recived_amount: '10.0000',
          customer_order_id: 'other',
        }),
      ).toMatchObject({ amountPaisa: 1_000, tranId: 'other' });
    });

    it('never takes the ordered amount for the received one', async () => {
      const { amountPaisa } = await find('1000', { recived_amount: null });

      expect(amountPaisa).toBeNaN();
    });

    it('fails for a number that shurjoPay does not know', async () => {
      await expect(
        gateway.findResult({ tranId: TRAN_ID, reference: 'FAK-unknown' }),
      ).rejects.toThrow('check your order id');
    });
  });

  describe('when shurjoPay has a problem', () => {
    const PROBLEMS = {
      'gives no answer': () => {},
      'answers with an error page': (res) => {
        res.statusCode = 502;
        res.end('<html>Bad gateway</html>');
      },
      'answers with something else': (res) => res.end('{"sp_code":5}'),
      'cuts the connection': (res) => res.destroy(),
    };

    it.each(Object.keys(PROBLEMS))(
      'fails when it %s, and never says "not paid"',
      async (name) => {
        const { reference } = await gateway.createSession(SESSION);
        fake.failWith(PROBLEMS[name]);
        const hasty = createGateway({ timeoutMs: 300 });

        await expect(hasty.createSession(SESSION)).rejects.toThrow();
        const error = await hasty
          .findResult({ tranId: TRAN_ID, reference })
          .catch((e) => e);
        expect(error).toHaveProperty('message');
        expect(inspect(error, { depth: 10 })).not.toContain(MERCHANT.password);
      },
    );

    it('fails with the reason when the password is wrong', async () => {
      await expect(
        createGateway({ password: 'wrong' }).createSession(SESSION),
      ).rejects.toThrow('Unauthorized');
    });

    it.each([
      'https://evil.example/',
      // Right company, but everybody on the way could read the card number.
      'http://sandbox.securepay.shurjopayment.com/',
    ])('never sends the user to %s', async (checkoutUrl) => {
      const {
        createCompanyApi,
      } = require('../../src/adapters/payment/companyApi');
      const { checkPage } = createCompanyApi({
        company: 'shurjoPay',
        baseUrl: 'https://sandbox.shurjopayment.com',
        domain: 'shurjopayment.com',
        timeoutMs: 300,
      });

      expect(() => checkPage(checkoutUrl)).toThrow('not a safe page');
    });

    it('checks the page that shurjoPay answers with', async () => {
      let calls = 0;
      fake.failWith((res) => {
        calls += 1;
        res.end(
          JSON.stringify(
            calls === 1
              ? { token: 'x', store_id: 1 }
              : { checkout_url: 'https://evil.example/', sp_order_id: 'FAK1' },
          ),
        );
      });

      await expect(gateway.createSession(SESSION)).rejects.toThrow(
        'not a safe page',
      );
    });
  });
});
