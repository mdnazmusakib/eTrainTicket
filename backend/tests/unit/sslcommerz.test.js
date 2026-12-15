const {
  createSslcommerzGateway,
} = require('../../src/adapters/payment/sslcommerz');
const { STORE, startFakeSslcommerz } = require('../helpers/fakeSslcommerz');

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
  },
  productName: 'Train ticket: Turna Express (741), 1 seat',
};

describe('the adapter for SSLCommerz (R10.1, R10.4)', () => {
  let fake;
  let gateway;
  const createGateway = (change) =>
    createSslcommerzGateway({
      baseUrl: fake.url,
      storeId: STORE.id,
      storePassword: STORE.password,
      websiteUrl: 'http://localhost:5173',
      ...change,
    });

  beforeEach(async () => {
    fake = await startFakeSslcommerz();
    gateway = createGateway();
  });
  afterEach(() => fake.close());

  describe('createSession', () => {
    it('sends what the documentation asks for, and returns the page', async () => {
      const { url, reference } = await gateway.createSession(SESSION);

      expect(reference).toBe('F298BC45B0688E02768900C4F6B28C8B');

      expect(url).toBe(`${fake.url}/gwprocess/v4/gw.php?Q=PAY&tran=${TRAN_ID}`);
      const back = `http://localhost:5173/api/payments/${TRAN_ID}/return`;
      expect(fake.sessions).toEqual([
        {
          store_id: STORE.id,
          store_passwd: STORE.password,
          tran_id: TRAN_ID,
          total_amount: '916.50',
          currency: 'BDT',
          success_url: `${back}/success`,
          fail_url: `${back}/failed`,
          cancel_url: `${back}/cancelled`,
          cus_name: 'Rahim Uddin',
          cus_email: 'rahim@example.com',
          cus_phone: '01711111111',
          cus_add1: 'Online ticket',
          cus_city: 'Dhaka',
          cus_postcode: '1000',
          cus_country: 'Bangladesh',
          product_name: SESSION.productName,
          product_category: 'train ticket',
          product_profile: 'non-physical-goods',
          shipping_method: 'NO',
          emi_option: '0',
        },
      ]);
    });

    it('asks for messages only when the website has a public address', async () => {
      await createGateway({
        websiteUrl: 'https://etrain.example.com',
      }).createSession(SESSION);

      expect(fake.sessions[0].ipn_url).toBe(
        `https://etrain.example.com/api/payments/${TRAN_ID}/message`,
      );
    });

    it('shortens a long name, and never sends half an email address', async () => {
      await gateway.createSession({
        ...SESSION,
        customer: {
          ...SESSION.customer,
          name: 'R'.repeat(80),
          email: `${'r'.repeat(50)}@example.com`,
        },
      });

      expect(fake.sessions[0]).toMatchObject({
        cus_name: 'R'.repeat(50),
        cus_email: 'no-email@example.com',
      });
    });

    it('fails with the reason when the store is wrong', async () => {
      await expect(
        createGateway({ storePassword: 'wrong' }).createSession(SESSION),
      ).rejects.toThrow('Store Credential Error');
    });

    it('never sends the user to the website of somebody else', async () => {
      fake.failWith((res) =>
        res.end(
          JSON.stringify({
            status: 'SUCCESS',
            GatewayPageURL: 'https://sslcommerz.com.evil.example/pay',
          }),
        ),
      );

      await expect(gateway.createSession(SESSION)).rejects.toThrow();
    });
  });

  describe('findResult', () => {
    const find = async () => {
      await gateway.createSession(SESSION);
      return gateway.findResult({ tranId: TRAN_ID });
    };

    it('says NOT_TRIED when the user has not paid yet', async () => {
      expect(await find()).toEqual({ status: 'NOT_TRIED' });
    });

    it.each(['VALID', 'VALIDATED'])('finds the money: %s', async (status) => {
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID, { status });

      expect(await gateway.findResult({ tranId: TRAN_ID })).toEqual({
        status: 'PAID',
        tranId: TRAN_ID,
        valId: `val-1-${TRAN_ID}`,
        amountPaisa: 91_650,
        currency: 'BDT',
        isRisky: false,
      });
      // The documentation: "You must validate your transaction".
      expect(fake.calls.at(-1)).toBe('/validator/api/validationserverAPI.php');
    });

    it.each([
      ['FAILED', 'FAILED'],
      ['CANCELLED', 'CANCELLED'],
      ['EXPIRED', 'CANCELLED'],
      ['UNATTEMPTED', 'NOT_TRIED'],
      ['PENDING', 'PENDING'],
      // We do not know it, so we ask again later.
      ['SOMETHING_NEW', 'PENDING'],
    ])('understands %s as %s', async (status, expected) => {
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID, { status });

      expect(await gateway.findResult({ tranId: TRAN_ID })).toEqual({
        status: expected,
      });
    });

    it('finds the money between other tries', async () => {
      await gateway.createSession(SESSION);
      for (const status of ['FAILED', 'VALID', 'FAILED']) {
        fake.addTry(TRAN_ID, { status });
      }

      expect(await gateway.findResult({ tranId: TRAN_ID })).toMatchObject({
        status: 'PAID',
        valId: `val-2-${TRAN_ID}`,
      });
    });

    it('waits while one try is still open at the bank', async () => {
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID, { status: 'PENDING' });
      fake.addTry(TRAN_ID, { status: 'FAILED' });

      expect(await gateway.findResult({ tranId: TRAN_ID })).toEqual({
        status: 'PENDING',
      });
    });

    it('uses the last try when there is no money', async () => {
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID, { status: 'CANCELLED' });
      fake.addTry(TRAN_ID, { status: 'FAILED' });

      expect(await gateway.findResult({ tranId: TRAN_ID })).toEqual({
        status: 'FAILED',
      });
    });

    it('reports money that came twice for one payment', async () => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID);
      fake.addTry(TRAN_ID);

      expect((await gateway.findResult({ tranId: TRAN_ID })).valId).toBe(
        `val-1-${TRAN_ID}`,
      );
      expect(log).toHaveBeenCalledWith(expect.stringContaining('2 times'));
      log.mockRestore();
    });

    it('passes on a risk, and the amount that was really paid', async () => {
      await gateway.createSession(SESSION);
      fake.addTry(TRAN_ID, { risk_level: '1', currency_amount: '10.00' });

      expect(await gateway.findResult({ tranId: TRAN_ID })).toMatchObject({
        isRisky: true,
        amountPaisa: 1_000,
      });
    });

    it.each(['19.99', '1.1', '500000.00', '8.95'])(
      'turns %s taka into whole paisa',
      async (amount) => {
        await gateway.createSession(SESSION);
        fake.addTry(TRAN_ID, { currency_amount: amount });

        const { amountPaisa } = await gateway.findResult({ tranId: TRAN_ID });

        expect(Number.isInteger(amountPaisa)).toBe(true);
        expect((amountPaisa / 100).toFixed(2)).toBe(Number(amount).toFixed(2));
      },
    );
  });

  describe('when SSLCommerz has a problem', () => {
    let hasty;
    beforeEach(() => {
      hasty = createGateway({ timeoutMs: 300 });
    });
    const PROBLEMS = {
      'gives no answer': () => {},
      'answers with an error page': (res) => {
        res.statusCode = 502;
        res.end('<html>Bad gateway</html>');
      },
      'answers with something else': (res) => res.end('{"status":5}'),
      'cuts the connection': (res) => res.destroy(),
    };

    it.each(Object.keys(PROBLEMS))(
      'fails when it %s, and never says "not paid"',
      async (name) => {
        fake.failWith(PROBLEMS[name]);

        await expect(hasty.createSession(SESSION)).rejects.toThrow();
        await expect(hasty.findResult({ tranId: TRAN_ID })).rejects.toThrow();
      },
    );

    it('fails when our store is not accepted', async () => {
      await expect(
        createGateway({ storePassword: 'wrong' }).findResult({
          tranId: TRAN_ID,
        }),
      ).rejects.toThrow('FAILED');
    });

    it('never puts the password into an error', async () => {
      for (const problem of Object.values(PROBLEMS)) {
        fake.failWith(problem);
        const error = await hasty
          .findResult({ tranId: TRAN_ID })
          .catch((e) => e);

        const { inspect } = require('node:util');
        expect(inspect(error, { depth: 10 })).not.toContain(STORE.password);
      }
    });
  });
});
