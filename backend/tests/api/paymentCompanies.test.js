const { randomUUID } = require('node:crypto');

const request = require('supertest');

const {
  createShurjopayGateway,
} = require('../../src/adapters/payment/shurjopay');
const {
  createSslcommerzGateway,
} = require('../../src/adapters/payment/sslcommerz');
const {
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { MERCHANT, startFakeShurjopay } = require('../helpers/fakeShurjopay');
const { STORE, startFakeSslcommerz } = require('../helpers/fakeSslcommerz');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;

describe('paying with a real company, from the click to the ticket (R10)', () => {
  let prisma;
  let app;
  let services;
  let fake;
  let shurjopay;
  let currentTime;
  let rahim;
  let karim;
  let coach;
  let log;

  const waitMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const as = (req) => req.set('Authorization', bearer(rahim.id, currentTime));
  const read = async ({ id }) =>
    (await as(request(app).get(`/api/bookings/${id}`))).body.booking;
  const runJob = () => services.paymentService.checkOpenPayments();
  const sendMessage = (tranId, body = 'status=VALID&amount=1') =>
    request(app)
      .post(`/api/payments/${tranId}/message`)
      .type('form')
      .send(body);
  /** SSLCommerz sends the browser back with a form. */
  const comeBack = (tranId, result) =>
    request(app)
      .post(`/api/payments/${tranId}/return/${result}`)
      .type('form')
      .send('status=VALID&val_id=false-number');

  const tryPayment = ({ id }, provider = 'SSLCOMMERZ') =>
    as(request(app).post(`/api/bookings/${id}/payments`))
      .set('Idempotency-Key', randomUUID())
      .send({ provider });
  async function startPayment(booking, provider) {
    const { status, body } = await tryPayment(booking, provider);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    const tranId =
      provider === 'SHURJOPAY'
        ? shurjopay.sessions.at(-1).order_id
        : fake.sessions.at(-1).tran_id;
    return { tranId, ...body };
  }
  async function holdAndStart(provider) {
    const { body } = await as(request(app).post('/api/bookings')).send({
      tripId: coach.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: [1, 2].map((seatNumber) => ({ coachId: coach.id, seatNumber })),
    });
    expect(body.error).toBeUndefined();
    return {
      booking: body.booking,
      ...(await startPayment(body.booking, provider)),
    };
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    const { tripId, coaches } = await findCoaches(
      prisma,
      703,
      TOMORROW,
      'SHOVAN',
    );
    coach = { ...coaches[0], tripId };
  });
  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    log = jest.spyOn(console, 'error').mockImplementation(() => {});
    fake = await startFakeSslcommerz();
    shurjopay = await startFakeShurjopay();
    const common = { websiteUrl: 'http://localhost:5173', timeoutMs: 1_500 };
    ({ app, services } = createTestApp({
      prisma,
      now: () => currentTime,
      paymentGateways: {
        SSLCOMMERZ: createSslcommerzGateway({
          baseUrl: fake.url,
          storeId: STORE.id,
          storePassword: STORE.password,
          ...common,
        }),
        SHURJOPAY: createShurjopayGateway({
          baseUrl: shurjopay.url,
          ...MERCHANT,
          ...common,
        }),
      },
    }));
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await fake.close();
    await shurjopay.close();
  });
  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it('sends the passenger, the train and the price of the booking', async () => {
    const { booking, paymentUrl } = await holdAndStart();

    expect(paymentUrl).toContain(`${fake.url}/gwprocess/v4/gw.php`);
    const user = await prisma.user.findUnique({ where: { id: rahim.id } });
    expect(fake.sessions[0]).toMatchObject({
      total_amount: (booking.totalPaisa / 100).toFixed(2),
      cus_name: user.name,
      cus_email: user.email,
      cus_phone: user.phone,
      product_name: expect.stringMatching(
        /^Train ticket: .+ \(703\), tickets: 2$/,
      ),
    });
    expect(JSON.stringify(fake.sessions)).not.toContain(user.nid);
  });

  it('pays: the browser comes back, and the seats are booked', async () => {
    const { booking, tranId } = await holdAndStart();
    fake.addTry(tranId);

    const { status, headers } = await comeBack(tranId, 'success');

    expect(status).toBe(303);
    expect(headers.location).toBe(`/bookings/${booking.id}?payment=return`);
    expect((await read(booking)).status).toBe('CONFIRMED');
  });

  it('confirms once when the message and the browser come together', async () => {
    const { booking, tranId } = await holdAndStart();
    fake.addTry(tranId);

    const answers = await Promise.all([
      sendMessage(tranId),
      comeBack(tranId, 'success'),
      sendMessage(tranId),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([200, 303, 200]);
    expect(await read(booking)).toMatchObject({
      status: 'CONFIRMED',
      refunds: [],
    });
  });

  it.each(['success', 'failed', 'cancelled'])(
    'does not believe "%s" without money at SSLCommerz',
    async (result) => {
      const { booking, tranId } = await holdAndStart();

      await sendMessage(tranId);
      await comeBack(tranId, result);

      expect((await read(booking)).status).not.toBe('CONFIRMED');
    },
  );

  it('does not cancel when the money is there, also after "cancelled"', async () => {
    const { booking, tranId } = await holdAndStart();
    fake.addTry(tranId);

    await comeBack(tranId, 'cancelled');

    expect((await read(booking)).status).toBe('CONFIRMED');
  });

  it('after "cancelled", the user can try again at once', async () => {
    const { booking, tranId } = await holdAndStart();

    await comeBack(tranId, 'cancelled');
    expect(await read(booking)).toMatchObject({
      status: 'HELD',
      payment: 'CANCELLED',
    });
    const second = await startPayment(booking);
    fake.addTry(second.tranId);
    await comeBack(second.tranId, 'success');

    expect((await read(booking)).status).toBe('CONFIRMED');
  });

  it('waits when the bank is not ready, also after "failed"', async () => {
    const { booking, tranId } = await holdAndStart();
    fake.addTry(tranId, { status: 'PENDING' });

    await comeBack(tranId, 'failed');

    expect(await read(booking)).toMatchObject({
      status: 'PENDING_PAYMENT',
      payment: 'PENDING',
    });
  });

  it('gives no seat for a wrong amount', async () => {
    const { booking, tranId } = await holdAndStart();
    fake.addTry(tranId, { currency_amount: '1.00' });

    await comeBack(tranId, 'success');

    expect((await read(booking)).status).toBe('PENDING_PAYMENT');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('is wrong'));
  });

  describe('a risky payment', () => {
    it('gives the money back and no ticket, and another card works', async () => {
      const { booking, tranId } = await holdAndStart();
      fake.addTry(tranId, { risk_level: '1', risk_title: 'Not Safe' });

      await comeBack(tranId, 'success');
      await sendMessage(tranId);

      expect(await read(booking)).toMatchObject({
        status: 'HELD',
        payment: 'REFUNDED',
        refunds: [{ reason: 'RISKY_PAYMENT', amountPaisa: booking.totalPaisa }],
      });
      const second = await startPayment(booking);
      fake.addTry(second.tranId);
      await comeBack(second.tranId, 'success');
      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('gives the money back also after the end of the time', async () => {
      const { booking, tranId } = await holdAndStart();
      fake.addTry(tranId, { risk_level: '1' });
      waitMs(10 * MINUTE);

      await runJob();

      expect(await read(booking)).toMatchObject({
        status: 'EXPIRED',
        refunds: [{ reason: 'RISKY_PAYMENT' }],
      });
    });
  });

  describe('when no browser and no message comes (R10.5)', () => {
    it('finds the money with the job', async () => {
      const { booking, tranId } = await holdAndStart();
      fake.addTry(tranId);
      waitMs(MINUTE);

      await runJob();

      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('ends a payment that nobody has tried, when its time is over', async () => {
      const { booking } = await holdAndStart();

      waitMs(9 * MINUTE - 1);
      await runJob();
      expect((await read(booking)).payment).toBe('PENDING');
      waitMs(1);
      await runJob();

      expect((await read(booking)).payment).toBe('CANCELLED');
    });

    it('finds money that comes after "cancelled", for 1 hour', async () => {
      const { booking, tranId } = await holdAndStart();
      await comeBack(tranId, 'cancelled');
      waitMs(60 * MINUTE - 1);
      fake.addTry(tranId);

      await runJob();

      // The seats are still free, so they are confirmed (BR-15).
      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('does not ask about a cancelled payment for ever', async () => {
      const { tranId } = await holdAndStart();
      await comeBack(tranId, 'cancelled');
      waitMs(60 * MINUTE);
      const before = fake.calls.length;

      await runJob();

      expect(fake.calls).toHaveLength(before);
    });
  });

  describe('when SSLCommerz does not answer', () => {
    const silence = () => {};

    it('gives the seats back to the user, who can try again', async () => {
      const { booking, tranId } = await holdAndStart();
      await comeBack(tranId, 'cancelled');
      fake.failWith(silence);

      const answer = await tryPayment(booking);

      expect(answer.status).toBe(503);
      expect(answer.body.error.message).toBe(
        'SSLCommerz does not answer right now. You were not charged, and your seats are still held. Please try again, or choose another payment company.',
      );
      expect(await read(booking)).toMatchObject({
        status: 'HELD',
        payment: 'NOT_STARTED',
      });
      // One clear sentence, and not a long technical error.
      expect(log).toHaveBeenLastCalledWith(
        expect.stringMatching(
          /^Payment \w+ has no page\. The seats are still held\.$/,
        ),
        'SSLCommerz did not answer in 1.5 seconds.',
      );
    });

    describe('2 times in a row (BR-50)', () => {
      const listUnavailable = async () =>
        (await request(app).get('/api/payments/providers')).body.unavailable;
      const countPayments = () => prisma.payment.count();

      /** @returns the booking after 2 tries without an answer */
      async function failTwice() {
        const { booking, tranId } = await holdAndStart();
        await comeBack(tranId, 'cancelled');
        fake.failWith(silence);
        await tryPayment(booking);
        expect(await listUnavailable()).toEqual([]);
        await tryPayment(booking);
        return booking;
      }

      it('refuses the next try at once, and the other company still works', async () => {
        const booking = await failTwice();
        const calls = fake.calls.length;
        const payments = await countPayments();

        const answer = await tryPayment(booking);

        expect(await listUnavailable()).toEqual(['SSLCOMMERZ']);
        expect(answer.status).toBe(503);
        expect(answer.body.error.message).toMatch(/^SSLCommerz does not/);
        // Nobody had to wait, and nothing was saved.
        expect(fake.calls).toHaveLength(calls);
        expect(await countPayments()).toBe(payments);
        expect((await read(booking)).status).toBe('HELD');
        await startPayment(booking, 'SHURJOPAY');
      });

      it('asks the company again after 2 minutes', async () => {
        const booking = await failTwice();
        fake.failWith(null);

        waitMs(2 * MINUTE - 1);
        expect((await tryPayment(booking)).status).toBe(503);
        waitMs(1);

        expect(await listUnavailable()).toEqual([]);
        await startPayment(booking);
      });

      it('keeps a page that is already open', async () => {
        const { booking } = await holdAndStart('SHURJOPAY');
        shurjopay.failWith(silence);
        const other = await as(request(app).post('/api/bookings')).send({
          tripId: coach.tripId,
          from: 'CGP',
          to: 'DAC',
          class: 'SHOVAN',
          seats: [{ coachId: coach.id, seatNumber: 3 }],
        });
        expect(other.body.error).toBeUndefined();
        await tryPayment(other.body.booking, 'SHURJOPAY');
        await tryPayment(other.body.booking, 'SHURJOPAY');
        expect(await listUnavailable()).toEqual(['SHURJOPAY']);

        // Back to the open page: it needs no new answer.
        expect((await tryPayment(booking, 'SHURJOPAY')).status).toBe(201);
      });

      it('does not close the open page when the other company is down', async () => {
        const booking = await failTwice();
        const { tranId } = await startPayment(booking, 'SHURJOPAY');

        expect((await tryPayment(booking)).status).toBe(503);

        expect(
          (await prisma.payment.findUnique({ where: { tranId } })).status,
        ).toBe('PENDING');
      });

      it('pauses nobody when all companies are down, so the user can try', async () => {
        const booking = await failTwice();
        shurjopay.failWith(silence);
        await tryPayment(booking, 'SHURJOPAY');
        await tryPayment(booking, 'SHURJOPAY');

        expect(await listUnavailable()).toEqual([]);
        const calls = fake.calls.length;
        await tryPayment(booking);
        expect(fake.calls.length).toBeGreaterThan(calls);
      });

      it('does not pause a company that answers "no"', async () => {
        const { booking, tranId } = await holdAndStart();
        await comeBack(tranId, 'cancelled');
        fake.failWith((res) => {
          res.statusCode = 500;
          res.end();
        });
        for (let i = 0; i < 3; i += 1) await tryPayment(booking);

        expect(await listUnavailable()).toEqual([]);
      });
    });

    it('sends the browser to the booking, and the job finds the money later', async () => {
      const { booking, tranId } = await holdAndStart();
      fake.addTry(tranId);
      fake.failWith(silence);

      const { status } = await comeBack(tranId, 'cancelled');

      expect(status).toBe(303);
      expect((await read(booking)).payment).toBe('PENDING');
      fake.failWith(null);
      waitMs(MINUTE);
      await runJob();
      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('answers the message with an error, so it comes again', async () => {
      const { tranId } = await holdAndStart();
      fake.failWith(silence);

      expect((await sendMessage(tranId)).status).toBe(500);
    });
  });

  describe('paying with shurjoPay (R10.1)', () => {
    it('pays: the browser comes back, and the seats are booked', async () => {
      const { booking, tranId, paymentUrl } = await holdAndStart('SHURJOPAY');
      expect(paymentUrl).toContain(`${shurjopay.url}/spaycheckout/`);
      shurjopay.finish(tranId, '1000');

      await comeBack(tranId, 'success');

      expect(await read(booking)).toMatchObject({
        status: 'CONFIRMED',
        paymentProvider: 'SHURJOPAY',
      });
    });

    it('understands a failed payment, also on the address for success', async () => {
      const { booking, tranId } = await holdAndStart('SHURJOPAY');
      shurjopay.finish(tranId, '1001');

      await comeBack(tranId, 'success');

      expect(await read(booking)).toMatchObject({
        status: 'HELD',
        payment: 'FAILED',
      });
    });

    it('finds the money with the job, because no message comes', async () => {
      const { booking, tranId } = await holdAndStart('SHURJOPAY');
      shurjopay.finish(tranId, '1000');
      waitMs(MINUTE);

      await runJob();

      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('gives no ticket when less money was received than ordered', async () => {
      const { booking, tranId } = await holdAndStart('SHURJOPAY');
      shurjopay.finish(tranId, '1000', { recived_amount: '1.0000' });

      await comeBack(tranId, 'success');

      expect((await read(booking)).status).toBe('PENDING_PAYMENT');
      expect(log).toHaveBeenCalledWith(expect.stringContaining('is wrong'));
    });

    it('does not take the money of another payment', async () => {
      const { booking, tranId } = await holdAndStart('SHURJOPAY');
      shurjopay.finish(tranId, '1000', { customer_order_id: 'other' });

      await comeBack(tranId, 'success');

      expect((await read(booking)).status).toBe('PENDING_PAYMENT');
    });
  });

  describe('choosing the company', () => {
    it('lists only the companies that have settings', async () => {
      const { body } = await request(app).get('/api/payments/providers');

      expect(body).toEqual({
        providers: ['SSLCOMMERZ', 'SHURJOPAY'],
        unavailable: [],
      });
    });

    it.each(['TEST', 'OTHER', undefined])('refuses %s', async (provider) => {
      const { booking } = await holdAndStart();

      const { status, body } = await as(
        request(app).post(`/api/bookings/${booking.id}/payments`),
      )
        .set('Idempotency-Key', randomUUID())
        .send({ provider });

      expect({ status, details: Object.keys(body.error.details) }).toEqual({
        status: 400,
        details: ['provider'],
      });
    });

    it('changes the company when nobody has paid at the first one', async () => {
      const { booking } = await holdAndStart();

      const second = await startPayment(booking, 'SHURJOPAY');

      expect(second.paymentUrl).toContain(shurjopay.url);
      expect(
        await prisma.payment.findMany({
          orderBy: { id: 'asc' },
          select: { provider: true, status: true },
        }),
      ).toEqual([
        { provider: 'SSLCOMMERZ', status: 'CANCELLED' },
        { provider: 'SHURJOPAY', status: 'PENDING' },
      ]);
      // No more time after the change (BR-09).
      expect(second.booking.remainingMs).toBe(booking.remainingMs);
    });

    it('gives the money back when the user pays on both pages', async () => {
      const { booking, tranId } = await holdAndStart();
      const second = await startPayment(booking, 'SHURJOPAY');
      shurjopay.finish(second.tranId, '1000');
      await comeBack(second.tranId, 'success');
      fake.addTry(tranId);

      await comeBack(tranId, 'success');

      expect(await read(booking)).toMatchObject({
        status: 'CONFIRMED',
        refunds: [
          { reason: 'SECOND_PAYMENT', amountPaisa: booking.totalPaisa },
        ],
      });
    });

    it.each([
      [
        'the bank is not ready',
        (tranId) => fake.addTry(tranId, { status: 'PENDING' }),
      ],
      ['the company does not answer', () => fake.failWith(() => {})],
      [
        'the amount is wrong',
        (tranId) => fake.addTry(tranId, { currency_amount: '1.00' }),
      ],
    ])('opens no second page when %s', async (_, happen) => {
      const { booking, tranId } = await holdAndStart();
      happen(tranId);

      const { status, body } = await tryPayment(booking, 'SHURJOPAY');

      expect({ status, code: body.error?.code }).toEqual({
        status: 409,
        code: 'PAYMENT_IN_PROGRESS',
      });
      expect(shurjopay.sessions).toEqual([]);
    });

    it('opens no second page when the first one is paid', async () => {
      const { booking, tranId } = await holdAndStart();
      fake.addTry(tranId);

      expect((await tryPayment(booking, 'SHURJOPAY')).status).toBe(409);

      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('cannot change the payment of another user', async () => {
      const { booking } = await holdAndStart();

      const { status } = await tryPayment(booking, 'SHURJOPAY').set(
        'Authorization',
        bearer(karim.id, currentTime),
      );

      expect(status).toBe(404);
      expect((await read(booking)).payment).toBe('PENDING');
    });
  });

  describe('too many messages for one payment (R15.2)', () => {
    const countQuestions = () => fake.calls.length;

    it('asks the company at most 10 times per minute', async () => {
      const { tranId } = await holdAndStart();
      for (let i = 0; i < 10; i += 1) {
        expect((await sendMessage(tranId)).status).toBe(200);
      }
      const before = countQuestions();

      expect((await sendMessage(tranId)).status).toBe(429);
      // The browser of an honest user never sees an error page.
      expect((await comeBack(tranId, 'success')).status).toBe(303);

      expect(countQuestions()).toBe(before);
    });

    it('still finds the money with the job', async () => {
      const { booking, tranId } = await holdAndStart();
      for (let i = 0; i < 11; i += 1) await sendMessage(tranId);
      fake.addTry(tranId);
      waitMs(MINUTE);

      await runJob();

      expect((await read(booking)).status).toBe('CONFIRMED');
    });

    it('does not slow down the payment of another user', async () => {
      const first = await holdAndStart();
      for (let i = 0; i < 11; i += 1) await sendMessage(first.tranId);
      await comeBack(first.tranId, 'cancelled');
      const second = await startPayment(first.booking, 'SHURJOPAY');

      expect((await sendMessage(second.tranId)).status).toBe(200);
    });
  });

  it('knows no other payment', async () => {
    expect((await comeBack('unknown', 'success')).headers.location).toBe(
      '/bookings',
    );
    expect((await sendMessage('unknown')).status).toBe(404);
  });

  it('has no test page: nobody can pay without money', async () => {
    const { tranId } = await holdAndStart();

    const { status } = await request(app)
      .post(`/api/test-gateway/payments/${tranId}`)
      .send({ action: 'PAY' });

    expect(status).toBe(404);
  });
});
