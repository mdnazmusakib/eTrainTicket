const { randomUUID } = require('node:crypto');

const request = require('supertest');

const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('payment (R10)', () => {
  let prisma;
  let app;
  let services;
  let currentTime;
  let rahim;
  let karim;
  let tomorrow;

  const waitMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const call = (method, path, user) => {
    const agent = request(app);
    return agent[method](`/api/bookings${path}`).set(
      'Authorization',
      bearer(user.id, currentTime),
    );
  };

  const tryHold = (user, numbers = [1], trip = tomorrow) =>
    call('post', '', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
    });
  async function hold(...input) {
    const { status, body } = await tryHold(...input);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.booking;
  }
  const start = (user, { id }, key = randomUUID()) =>
    call('post', `/${id}/payments`, user)
      .set('Idempotency-Key', key)
      .send({ provider: 'TEST' });
  const release = (user, { id }) => call('post', `/${id}/release`, user);
  const read = async (user, { id }) =>
    (await call('get', `/${id}`, user)).body.booking;

  /** Starts a payment, and returns its number. */
  async function startPayment(user, booking) {
    const { status, body } = await start(user, booking);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.paymentUrl.split('/').at(-1);
  }
  /** A click on the payment page. */
  const click = (tranId, action) =>
    request(app).post(`/api/test-gateway/payments/${tranId}`).send({ action });
  const pay = (tranId) => click(tranId, 'PAY');
  const getPayments = () =>
    prisma.payment.findMany({
      orderBy: { id: 'asc' },
      include: { refund: true },
    });

  function expectRefused({ status, body }, code, expectedStatus = 409) {
    expect({ status, code: body.error?.code }).toEqual({
      status: expectedStatus,
      code,
    });
    return body.error;
  }
  /** The payment service gives this answer from now on. */
  const answerWith = (change) => {
    const { findResult } = services.paymentGateways.TEST;
    return jest
      .spyOn(services.paymentGateways.TEST, 'findResult')
      .mockImplementation(async (payment) => ({
        ...(await findResult(payment)),
        ...change,
      }));
  };

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    tomorrow = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    ({ app, services } = createTestApp({ prisma, now: () => currentTime }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('POST /bookings/:id/payments: start (R10.1, R10.3)', () => {
    it('opens a payment page with the price of the booking (R9.5)', async () => {
      const booking = await hold(rahim, [1, 2]);

      const { status, body } = await start(rahim, booking);

      expect(status).toBe(201);
      expect(body.booking).toMatchObject({
        status: 'PENDING_PAYMENT',
        remainingMs: 10 * MINUTE,
        payRemainingMs: 9 * MINUTE,
        payment: 'PENDING',
      });
      const tranId = body.paymentUrl.split('/').at(-1);
      // SSLCommerz allows 30 characters.
      expect(tranId).toMatch(/^[0-9a-f]{24}$/);
      const page = await request(app).get(
        `/api/test-gateway/payments/${tranId}`,
      );
      expect(page.body.payment).toEqual({
        tranId,
        status: 'PENDING',
        amountPaisa: booking.totalPaisa,
        remainingMs: 9 * MINUTE,
      });
    });

    it.each(['PAY', 'FAIL'])(
      'answers the same for the same key, also after %s',
      async (action) => {
        const booking = await hold(rahim);
        const key = randomUUID();

        const first = await start(rahim, booking, key);
        await click(first.body.paymentUrl.split('/').at(-1), action);
        const second = await start(rahim, booking, key);

        expect(second.status).toBe(201);
        expect(second.body.paymentUrl).toBe(first.body.paymentUrl);
        expect(await prisma.payment.count()).toBe(1);
      },
    );

    it('opens the same page for another tab while it is open', async () => {
      const booking = await hold(rahim);

      const first = await start(rahim, booking);
      const second = await start(rahim, booking);

      expect(second.body.paymentUrl).toBe(first.body.paymentUrl);
    });

    it('starts only one payment for 10 requests at the same moment', async () => {
      const booking = await hold(rahim);
      const key = randomUUID();

      const answers = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          start(rahim, booking, i < 5 ? key : randomUUID()),
        ),
      );

      expect(answers.map(({ status }) => status)).toEqual(Array(10).fill(201));
      expect(new Set(answers.map(({ body }) => body.paymentUrl)).size).toBe(1);
      expect(await prisma.payment.count()).toBe(1);
    });

    it('needs a key, and refuses strange ones', async () => {
      const booking = await hold(rahim);
      const without = await call('post', `/${booking.id}/payments`, rahim).send(
        {
          provider: 'TEST',
        },
      );

      expectRefused(without, 'INVALID_INPUT', 400);
      expectRefused(await start(rahim, booking, 'short'), 'INVALID_INPUT', 400);
      expectRefused(
        await start(rahim, booking, 'x'.repeat(65)),
        'INVALID_INPUT',
        400,
      );
    });

    it('starts nothing for the booking of another user', async () => {
      const booking = await hold(rahim);

      expect((await start(karim, booking)).status).toBe(404);

      // The answer alone is not enough: something could happen silently.
      expect(await prisma.payment.count()).toBe(0);
      expect((await read(rahim, booking)).status).toBe('HELD');
    });

    it('hides the payment of another user, also with their key', async () => {
      const booking = await hold(rahim);
      const key = randomUUID();
      await start(rahim, booking, key);

      expect((await start(karim, booking, key)).status).toBe(404);
    });

    it('allows 10 starts per minute (R15.2)', async () => {
      for (let i = 0; i < 10; i += 1) {
        expect((await start(rahim, { id: 1 })).status).toBe(404);
      }

      expect((await start(rahim, { id: 1 })).status).toBe(429);
    });

    it('gives the seats back to the user when the payment service is broken', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const broken = jest
        .spyOn(services.paymentGateways.TEST, 'createSession')
        .mockRejectedValue(new Error('simulated'));
      const booking = await hold(rahim);

      expectRefused(await start(rahim, booking), 'PAYMENT_NOT_STARTED', 503);
      expect((await read(rahim, booking)).status).toBe('HELD');

      broken.mockRestore();
      await startPayment(rahim, booking);
      expect((await getPayments()).map(({ status }) => status)).toEqual([
        'NOT_STARTED',
        'PENDING',
      ]);
    });
  });

  describe('the result (R10.4, R10.7)', () => {
    it('paid: the booking is confirmed, and the seats are kept', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);

      const { status, body } = await pay(tranId);

      expect(status).toBe(200);
      expect(body.returnUrl).toBe(`/bookings/${booking.id}?payment=return`);
      expect(await read(rahim, booking)).toMatchObject({
        status: 'CONFIRMED',
        payment: 'PAID',
        refunds: [],
        remainingMs: 0,
        payRemainingMs: 0,
      });
      waitMs(HOUR);
      expectRefused(await tryHold(karim), 'SEAT_TAKEN');
    });

    it.each([
      ['FAIL', 'FAILED'],
      ['CANCEL', 'CANCELLED'],
    ])(
      '%s: the seats stay held until the same end, and a new try works',
      async (action, payment) => {
        const booking = await hold(rahim);
        const first = await startPayment(rahim, booking);
        waitMs(4 * MINUTE);

        await click(first, action);

        expect(await read(rahim, booking)).toMatchObject({
          status: 'HELD',
          payment,
          remainingMs: 6 * MINUTE,
          payRemainingMs: 5 * MINUTE,
        });
        const second = await startPayment(rahim, booking);
        expect(second).not.toBe(first);
        await pay(second);
        expect((await read(rahim, booking)).status).toBe('CONFIRMED');
      },
    );

    it('opens the page also in the last millisecond, for 1 minute', async () => {
      const booking = await hold(rahim);
      waitMs(8 * MINUTE - 1);
      const tranId = await startPayment(rahim, booking);
      const getStatus = async () =>
        (await request(app).get(`/api/test-gateway/payments/${tranId}`)).body
          .payment;

      // 1 ms + 2 minutes, and 1 of them is for the confirmation.
      expect(await getStatus()).toMatchObject({
        status: 'PENDING',
        remainingMs: MINUTE + 1,
      });
      waitMs(MINUTE);
      expect(await getStatus()).toMatchObject({
        status: 'PENDING',
        remainingMs: 1,
      });
      waitMs(1);
      expect((await getStatus()).status).toBe('CANCELLED');
    });

    it('a second try cannot start in the last minute', async () => {
      const booking = await hold(rahim);
      await click(await startPayment(rahim, booking), 'FAIL');

      waitMs(9 * MINUTE - 1);
      const tranId = await startPayment(rahim, booking);
      await click(tranId, 'FAIL');
      waitMs(1);

      expectRefused(await start(rahim, booking), 'TOO_LATE_TO_PAY');
    });

    it('10 equal confirmations at the same moment confirm once', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      services.paymentGateways.TEST.finish(tranId, 'PAY');

      await Promise.all(
        Array.from({ length: 10 }, () =>
          services.paymentService.settle(tranId),
        ),
      );
      await services.paymentService.settle(tranId);

      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
      expect(await getPayments()).toEqual([
        expect.objectContaining({ status: 'PAID', refund: null }),
      ]);
    });

    it('a message without money changes nothing', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);

      await services.paymentService.settle(tranId);
      await services.paymentService.settle('an-unknown-number');

      expect((await read(rahim, booking)).status).toBe('PENDING_PAYMENT');
    });

    it.each([
      ['less money', { amountPaisa: 100 }],
      ['more money', { amountPaisa: 100_000_000 }],
      ['another currency', { currency: 'USD' }],
      ['the number of another payment', { tranId: 'other' }],
    ])('does not confirm %s, and reports it', async (_, change) => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      answerWith(change);

      await pay(tranId);

      expect((await read(rahim, booking)).status).toBe('PENDING_PAYMENT');
      expect(log).toHaveBeenCalledWith(expect.stringContaining(tranId));
    });

    it('one payment there never pays for two bookings here', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const [mine, other] = [await hold(rahim), await hold(karim, [2])];
      const numbers = [
        await startPayment(rahim, mine),
        await startPayment(karim, other),
      ];
      answerWith({ valId: 'the-same' });

      await pay(numbers[0]);
      await pay(numbers[1]);

      expect((await read(rahim, mine)).status).toBe('CONFIRMED');
      expect((await read(karim, other)).status).toBe('PENDING_PAYMENT');
    });

    it('tells open seat pages that the seat is sold now', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      const changed = jest.fn();
      services.events.on('seats.changed', changed);

      await pay(tranId);

      expect(changed).toHaveBeenCalledWith({ tripId: tomorrow.tripId });
    });
  });

  describe('money that comes too late (R5.5, BR-15)', () => {
    /** The user pays in time, but we hear about it only after the end. */
    async function payButTellLate(booking, user = rahim) {
      const tranId = await startPayment(user, booking);
      waitMs(8.5 * MINUTE);
      await click(tranId, 'PAY_SLOWLY');
      waitMs(2 * MINUTE);
      return tranId;
    }
    const settle = (tranId) => services.paymentService.settle(tranId);
    const getRefunds = async () =>
      (await getPayments()).map(({ status, refund }) => ({
        status,
        reason: refund?.reason,
        amountPaisa: refund?.amountPaisa,
      }));

    it('confirms when the seats are still free, with all counters', async () => {
      const trip = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
      const booking = await hold(rahim, [1, 2], trip);
      const tranId = await payButTellLate(booking);
      await services.bookingLifecycle.expireOverdue();
      expect(await prisma.seatReservation.count()).toBe(0);

      await settle(tranId);

      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
      // 2 seats on 9 parts of the route.
      expect(await prisma.seatReservation.count()).toBe(18);
      expect((await prisma.dailyTicketCount.findFirst()).count).toBe(2);
      expect((await prisma.quotaAllocation.findFirst()).used).toBe(2);
      expectRefused(await tryHold(karim, [2], trip), 'SEAT_TAKEN');
    });

    it('gives all money back when one seat is gone', async () => {
      const booking = await hold(rahim, [1, 2]);
      const tranId = await payButTellLate(booking);
      const other = await hold(karim, [2]);

      await settle(tranId);
      await settle(tranId);

      expect(await read(rahim, booking)).toMatchObject({
        status: 'EXPIRED',
        payment: 'REFUNDED',
        refunds: [
          { reason: 'LATE_PAYMENT_NO_SEAT', amountPaisa: booking.totalPaisa },
        ],
      });
      expect((await read(karim, other)).status).toBe('HELD');
      // Nothing was taken half.
      expect(await prisma.seatReservation.count()).toBe(9);
    });

    it('gives the money back when the user has 4 other tickets by now', async () => {
      const booking = await hold(rahim, [1]);
      const tranId = await payButTellLate(booking);
      await prisma.dailyTicketCount.updateMany({ data: { count: 4 } });
      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: 'EXPIRED' },
      });
      await prisma.seatReservation.deleteMany();

      await settle(tranId);

      expect(await getRefunds()).toEqual([
        {
          status: 'REFUNDED',
          reason: 'LATE_PAYMENT_NO_SEAT',
          amountPaisa: booking.totalPaisa,
        },
      ]);
      expect(await prisma.seatReservation.count()).toBe(0);
    });

    it('gives the money back when the train has left', async () => {
      // 703 leaves tomorrow at 15:00 in Dhaka, which is 09:00Z.
      const booking = await hold(rahim);
      const tranId = await payButTellLate(booking);
      await services.bookingLifecycle.expireOverdue();
      currentTime = new Date(`${TOMORROW}T09:00:00Z`);

      await settle(tranId);

      expect((await getRefunds())[0].reason).toBe('LATE_PAYMENT_NO_SEAT');
    });

    it('gives the money back for released seats, also when they are free', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      await release(rahim, booking);

      await pay(tranId);

      expect(await read(rahim, booking)).toMatchObject({
        status: 'CANCELLED',
        refunds: [{ reason: 'RELEASED', amountPaisa: booking.totalPaisa }],
      });
    });

    it('counts only the first of two payments, and gives the second back', async () => {
      const booking = await hold(rahim);
      const first = await startPayment(rahim, booking);
      await click(first, 'FAIL');
      const second = await startPayment(rahim, booking);
      await pay(second);
      // The payment service changes its mind about the first one.
      await prisma.payment.update({
        where: { tranId: first },
        data: { status: 'PENDING' },
      });
      answerWith({ status: 'PAID', valId: 'from-the-first' });

      await settle(first);

      expect(await read(rahim, booking)).toMatchObject({
        status: 'CONFIRMED',
        refunds: [
          { reason: 'SECOND_PAYMENT', amountPaisa: booking.totalPaisa },
        ],
      });
    });

    it('never loses money after a failed try: a later success counts', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      await click(tranId, 'FAIL');
      answerWith({ status: 'PAID', valId: 'after-all' });

      await settle(tranId);

      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
    });

    it('the end and the money at the same moment: a paid seat or a refund', async () => {
      for (let round = 0; round < 5; round += 1) {
        await clearBookings(prisma);
        currentTime = NOON;
        const booking = await hold(rahim);
        const tranId = await payButTellLate(booking);

        const [, , answer] = await Promise.all([
          settle(tranId),
          services.bookingLifecycle.expireOverdue(),
          tryHold(karim),
        ]);

        const { status, refunds } = await read(rahim, booking);
        const hasSeat = answer.status !== 201;
        expect({ status, refunds: refunds.length }).toEqual(
          hasSeat
            ? { status: 'CONFIRMED', refunds: 0 }
            : { status: 'EXPIRED', refunds: 1 },
        );
        expect(await prisma.seatReservation.count()).toBe(9);
      }
    });

    it('shows an open payment after the end', async () => {
      const booking = await hold(rahim);
      await startPayment(rahim, booking);
      waitMs(10 * MINUTE);

      expect(await read(rahim, booking)).toMatchObject({
        status: 'EXPIRED',
        payment: 'PENDING',
      });
    });
  });

  describe('the job for lost messages (R10.5)', () => {
    const runJob = () => services.paymentService.checkOpenPayments();

    it('finds money that nobody has told us about', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      services.paymentGateways.TEST.finish(tranId, 'PAY');

      waitMs(MINUTE - 1);
      await runJob();
      expect((await read(rahim, booking)).status).toBe('PENDING_PAYMENT');
      waitMs(1);
      await runJob();

      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
    });

    it('ends a payment that nobody has finished', async () => {
      const booking = await hold(rahim);
      await startPayment(rahim, booking);
      waitMs(9 * MINUTE);

      await runJob();

      expect((await getPayments())[0].status).toBe('CANCELLED');
    });

    it('ends a payment without a page: the server stopped in between', async () => {
      const booking = await hold(rahim);
      await startPayment(rahim, booking);
      await prisma.payment.updateMany({ data: { gatewayUrl: null } });
      waitMs(MINUTE);

      await runJob();

      expect((await getPayments())[0].status).toBe('NOT_STARTED');
      expect((await read(rahim, booking)).status).toBe('HELD');
    });

    it('stops to ask after 24 hours without a result, but never with money', async () => {
      const booking = await hold(rahim);
      await startPayment(rahim, booking);
      const spy = answerWith({ status: 'PENDING' });
      waitMs(24 * HOUR - 1);
      await runJob();
      expect((await getPayments())[0].status).toBe('PENDING');
      waitMs(1);
      await runJob();
      expect((await getPayments())[0].status).toBe('CANCELLED');

      jest.spyOn(console, 'error').mockImplementation(() => {});
      await prisma.payment.updateMany({ data: { status: 'PENDING' } });
      spy.mockImplementation(async () => ({ status: 'PAID', amountPaisa: 1 }));
      await runJob();
      expect((await getPayments())[0].status).toBe('PENDING');
    });

    it('goes on when one payment makes a problem', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const [mine, other] = [await hold(rahim), await hold(karim, [2])];
      const broken = await startPayment(rahim, mine);
      services.paymentGateways.TEST.finish(
        await startPayment(karim, other),
        'PAY',
      );
      const { findResult } = services.paymentGateways.TEST;
      jest
        .spyOn(services.paymentGateways.TEST, 'findResult')
        .mockImplementation(async (tranId) => {
          if (tranId === broken) throw new Error('simulated');
          return findResult(tranId);
        });
      waitMs(MINUTE);

      await runJob();

      expect((await read(karim, other)).status).toBe('CONFIRMED');
    });
  });

  describe('waiting time after an unpaid hold (BR-32)', () => {
    const seatMap = async (user) =>
      (
        await request(app)
          .get(`/api/trips/${tomorrow.tripId}/seat-map`)
          .query({ from: 'CGP', to: 'DAC', class: 'SHOVAN' })
          .set('Authorization', bearer(user.id, currentTime))
      ).body.seatMap;

    it('stops this user on this train for exactly 5 minutes', async () => {
      await hold(rahim);
      waitMs(8 * MINUTE);

      const error = expectRefused(await tryHold(rahim), 'MUST_WAIT');
      expect(error.message).toContain('5 minutes');
      expect((await seatMap(rahim)).waitMs).toBe(5 * MINUTE);
      expect((await seatMap(karim)).waitMs).toBe(0);
      waitMs(5 * MINUTE - 1);
      expect(
        expectRefused(await tryHold(rahim), 'MUST_WAIT').message,
      ).toContain('1 minute.');
      waitMs(1);

      expect((await seatMap(rahim)).waitMs).toBe(0);
      await hold(rahim);
    });

    it('counts from the end of the hold, not from the next job', async () => {
      await hold(rahim);
      waitMs(13 * MINUTE);

      await hold(rahim);
    });

    it('does not stop another user or another train', async () => {
      await hold(rahim);
      waitMs(8 * MINUTE);

      await hold(karim);
      await hold(
        rahim,
        [1],
        await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN'),
      );
    });

    it('a quick release costs nothing, a late one does', async () => {
      const quick = await hold(rahim);
      waitMs(2 * MINUTE);
      await release(rahim, quick);
      const late = await hold(rahim);
      waitMs(2 * MINUTE + 1);
      await release(rahim, late);

      expectRefused(await tryHold(rahim), 'MUST_WAIT');
    });

    it('does not stop a user whose money came too late', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      services.paymentGateways.TEST.finish(tranId, 'PAY');
      waitMs(10 * MINUTE);
      await hold(karim);
      expectRefused(await tryHold(rahim, [2]), 'MUST_WAIT');

      await services.paymentService.settle(tranId);

      await hold(rahim, [2]);
    });

    it('does not stop a user when our payment service was broken', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest
        .spyOn(services.paymentGateways.TEST, 'createSession')
        .mockRejectedValue(new Error('simulated'));
      const booking = await hold(rahim);
      await start(rahim, booking);
      waitMs(10 * MINUTE);

      await hold(rahim);
    });
  });

  describe('the test payment page', () => {
    it('answers 404 for an unknown payment and 400 for a wrong action', async () => {
      const path = '/api/test-gateway/payments/unknown';

      expect((await request(app).get(path)).status).toBe(404);
      expect((await click('unknown', 'PAY')).status).toBe(404);
      expect((await click('unknown', 'STEAL')).status).toBe(400);
    });
  });

  it('the database refuses a second successful payment', async () => {
    const booking = await hold(rahim);
    await pay(await startPayment(rahim, booking));

    await expect(
      prisma.payment.create({
        data: {
          bookingId: booking.id,
          idempotencyKey: randomUUID(),
          provider: 'TEST',
          tranId: 'second',
          valId: 'second',
          amountPaisa: 100,
          status: 'PAID',
          createdAt: NOON,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
