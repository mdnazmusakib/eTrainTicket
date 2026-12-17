const { randomUUID } = require('node:crypto');

const request = require('supertest');

const { PNR_PATTERN, createPnr } = require('../../src/lib/pnr');
const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
  findCoaches,
  insertPassengers,
  markAsPaid,
  prepareTrips,
} = require('../helpers/bookings');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { bearer, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const FAKE_PNR = 'K7M2XW9QTB';

describe('tickets (R11.1, R19, R21.3)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let mailer;
  let currentTime;
  let rahim;
  let karim;
  let trips;

  const waitMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const call = (method, path, user) => {
    const agent = request(app);
    const sent = agent[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };

  /** Holds seats in the first SHOVAN coach, CGP to DAC. */
  async function hold(user, numbers = [1], trip = trips.tomorrow) {
    const { status, body } = await call('post', '/bookings', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
    });
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.booking;
  }
  async function startPayment(user, { id }) {
    const { status, body } = await call(
      'post',
      `/bookings/${id}/payments`,
      user,
    )
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.paymentUrl.split('/').at(-1);
  }
  const click = (tranId, action) =>
    request(app).post(`/api/test-gateway/payments/${tranId}`).send({ action });
  const read = async (user, { id }) =>
    (await call('get', `/bookings/${id}`, user)).body.booking;

  /** Holds and pays, like a user. */
  async function buy(user, numbers, trip) {
    const booking = await hold(user, numbers, trip);
    await click(await startPayment(user, booking), 'PAY');
    return read(user, booking);
  }
  const check = (pnr, user = karim) => call('get', `/tickets/${pnr}`, user);
  const list = async (user = rahim) =>
    (await call('get', '/bookings', user)).body;
  const idsOf = (bookings) => bookings.map(({ id }) => id);

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    trips = {
      tomorrow: await findCoaches(prisma, 703, TOMORROW, 'SHOVAN'),
      inSixDays: await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN'),
    };
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    ({ app, services, mails, mailer } = createTestApp({
      prisma,
      now: () => currentTime,
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('the PNR', () => {
    it('comes with the payment, not before', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      expect((await read(rahim, booking)).pnr).toBeNull();

      await click(tranId, 'PAY');

      expect((await read(rahim, booking)).pnr).toMatch(PNR_PATTERN);
    });

    it('is different for every booking, and never changes', async () => {
      const first = await buy(rahim, [1]);
      const second = await buy(rahim, [2]);

      expect(second.pnr).not.toBe(first.pnr);
      expect((await read(rahim, first)).pnr).toBe(first.pnr);
    });
  });

  describe('GET /tickets/:pnr: is it real? (R19)', () => {
    it('shows a real ticket, without the whole NID and phone (R19.2)', async () => {
      const booking = await buy(rahim, [1, 2]);

      const { status, body, headers, text } = await check(booking.pnr);

      expect(status).toBe(200);
      expect(body).toEqual({
        result: 'VALID',
        ticket: {
          train: booking.trip.train,
          class: 'SHOVAN',
          isExtra: false,
          from: 'CGP',
          to: 'DAC',
          departureAt: booking.departureAt,
          arrivalAt: booking.arrivalAt,
          seats: booking.seats.map(({ label }) => ({ type: 'SEAT', label })),
          passenger: {
            name: 'Test Passenger',
            nid: '******0000',
            phone: '*******0000',
          },
        },
      });
      expect(headers['cache-control']).toBe('no-store');
      for (const secret of [rahim.nid, rahim.phone, rahim.email]) {
        expect(text).not.toContain(secret);
      }
    });

    it('says FAKE for a PNR that does not exist', async () => {
      await buy(rahim);

      const { status, body } = await check(FAKE_PNR);

      expect(status).toBe(200);
      expect(body).toEqual({ result: 'FAKE', ticket: null });
    });

    it('says that the journey is over, from the minute of the arrival', async () => {
      const { pnr, arrivalAt } = await buy(rahim);
      currentTime = new Date(Date.parse(arrivalAt) - 1);
      expect((await check(pnr)).body.result).toBe('VALID');
      waitMs(1);

      const { body } = await check(pnr);

      expect(body.result).toBe('JOURNEY_OVER');
      expect(body.ticket.passenger.name).toBe('Test Passenger');
    });

    it.each([
      ['CANCELLED', false],
      ['REFUNDED', true],
    ])('says %s, and shows no details', async (result, isRefunded) => {
      // cancellation.test.js cancels with the real steps.
      const { id, pnr, totalPaisa } = await buy(rahim);
      await prisma.booking.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      if (isRefunded) {
        const payment = await prisma.payment.findFirst();
        await prisma.refund.create({
          data: {
            paymentId: payment.id,
            reason: 'RELEASED',
            amountPaisa: totalPaisa,
            createdAt: currentTime,
          },
        });
      }

      expect((await check(pnr)).body).toEqual({ result, ticket: null });
    });

    it('stays valid when the user has paid twice, and one payment goes back', async () => {
      const booking = await buy(rahim);
      await prisma.payment.create({
        data: {
          bookingId: booking.id,
          idempotencyKey: randomUUID(),
          provider: 'TEST',
          tranId: randomUUID(),
          valId: randomUUID(),
          amountPaisa: booking.totalPaisa,
          status: 'REFUNDED',
          createdAt: currentTime,
          finishedAt: currentTime,
          refund: {
            create: {
              reason: 'SECOND_PAYMENT',
              amountPaisa: booking.totalPaisa,
              createdAt: currentTime,
            },
          },
        },
      });

      expect((await check(booking.pnr)).body.result).toBe('VALID');
    });

    it('works for every role, but not for guests (R19.2)', async () => {
      const { pnr } = await buy(rahim);
      const roles = ['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE', 'ADMIN'];

      for (const [index, role] of roles.entries()) {
        const user = await insertUser(prisma, {
          name: 'Test Person',
          email: `role${index}@example.com`,
          phone: `0180000000${index}`,
          nid: `700000000${index}`,
          role,
        });
        expect((await check(pnr, user)).body.result).toBe('VALID');
      }
      const guest = await check(pnr, null);
      expect(guest.status).toBe(401);
      expect(guest.text).not.toContain('Passenger');
    });

    it.each(['123', 'K7M2XW9QT0', 'k7m2xw9qtb', "'%20OR%201=1--", '%25%25'])(
      'answers 400 for "%s", which can never be a PNR',
      async (pnr) => {
        const { status, body } = await check(pnr);

        expect(status).toBe(400);
        expect(body.error.details.pnr).toMatch('10 letters and numbers');
      },
    );

    it('allows 30 checks per minute for one user (R15.2)', async () => {
      const { pnr } = await buy(rahim);
      for (let i = 0; i < 30; i += 1) {
        expect((await check(i % 2 ? FAKE_PNR : '123')).status).not.toBe(429);
      }

      expect((await check(pnr)).status).toBe(429);
      expect((await check(pnr, rahim)).status).toBe(200);
      waitMs(MINUTE);
      expect((await check(pnr)).status).toBe(200);
    });
  });

  describe('my bookings (R21.3)', () => {
    it('shows upcoming journeys, the next train first', async () => {
      const later = await buy(rahim, [1], trips.inSixDays);
      const sooner = await buy(rahim, [1]);
      await buy(karim, [2]);

      const { open, upcoming, past } = await list();

      expect(idsOf(upcoming)).toEqual([sooner.id, later.id]);
      expect(upcoming[0]).toEqual(sooner);
      expect([open, past]).toEqual([[], []]);
    });

    it('moves a journey to the past in the minute of its arrival', async () => {
      const booking = await buy(rahim);
      currentTime = new Date(Date.parse(booking.arrivalAt) - 1);
      expect(idsOf((await list()).upcoming)).toEqual([booking.id]);
      waitMs(1);

      const { upcoming, past } = await list();

      expect(upcoming).toEqual([]);
      expect(idsOf(past)).toEqual([booking.id]);
    });

    it('hides unpaid holds that are over, but keeps them in the database', async () => {
      const released = await hold(rahim, [1]);
      await call('post', `/bookings/${released.id}/release`, rahim);
      await hold(rahim, [2]);
      waitMs(8 * MINUTE);

      expect(await list()).toMatchObject({ open: [], upcoming: [], past: [] });
      expect(await prisma.booking.count()).toBe(2);
    });

    it('shows a hold with its time, as long as the user can pay', async () => {
      const booking = await hold(rahim);
      waitMs(MINUTE);

      const { open } = await list();

      expect(open).toEqual([
        { ...booking, remainingMs: 7 * MINUTE, payRemainingMs: 7 * MINUTE },
      ]);
    });

    it('shows an ended hold while we ask for the payment, then the refund', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      waitMs(8.5 * MINUTE);
      await click(tranId, 'PAY_SLOWLY');
      waitMs(2 * MINUTE);
      const waiting = await list();
      expect(waiting.open).toMatchObject([
        { id: booking.id, status: 'EXPIRED', payment: 'PENDING' },
      ]);

      // Somebody else has the seat now, so the money goes back.
      await buy(karim);
      await services.paymentService.settle(tranId);

      const { open, upcoming, past } = await list();
      expect([open, upcoming]).toEqual([[], []]);
      expect(past).toMatchObject([
        { id: booking.id, refunds: [{ reason: 'LATE_PAYMENT_NO_SEAT' }] },
      ]);
    });

    describe('many past journeys', () => {
      const getPast = (after, user = rahim) =>
        call('get', `/bookings/past?after=${after}`, user);

      /** Adds paid bookings directly: a user can buy only 4 per day. */
      async function insertPast(count, trip = trips.tomorrow) {
        const { arrivalAt } = await prisma.booking.findFirst({
          where: { tripId: trip.tripId },
        });
        await prisma.booking.createMany({
          data: Array.from({ length: count }, (_, index) => ({
            userId: rahim.id,
            tripId: trip.tripId,
            classCode: 'SHOVAN',
            fromStopIndex: 0,
            toStopIndex: 1,
            status: 'CONFIRMED',
            purchaseDate: NOON,
            usesQuota: false,
            expiresAt: NOON,
            createdAt: NOON,
            pnr: createPnr(),
            // Always 3 with the same arrival.
            arrivalAt: new Date(
              arrivalAt.getTime() - Math.floor(index / 3) * MINUTE,
            ),
          })),
        });
      }

      it('gives 10 at a time, each one exactly once', async () => {
        const { id, arrivalAt } = await hold(rahim);
        await markAsPaid(prisma, id);
        await insertPast(24);
        currentTime = new Date(arrivalAt);

        const pages = [await list()];
        while (pages.at(-1).hasMorePast) {
          const last = pages.at(-1).past.at(-1);
          pages.push((await getPast(last.id)).body);
        }

        const all = pages.flatMap(({ past }) => past);
        expect(pages.map(({ past }) => past.length)).toEqual([10, 10, 5]);
        expect(new Set(idsOf(all)).size).toBe(25);
        const rows = await prisma.booking.findMany({
          orderBy: [{ arrivalAt: 'desc' }, { id: 'desc' }],
        });
        expect(idsOf(all)).toEqual(idsOf(rows));
      });

      it('says that there are no more after exactly 10', async () => {
        const { id, arrivalAt } = await hold(rahim);
        await markAsPaid(prisma, id);
        await insertPast(9);
        currentTime = new Date(arrivalAt);

        const { past, hasMorePast } = await list();

        expect(past).toHaveLength(10);
        expect(hasMorePast).toBe(false);
      });

      it('answers 404 for the booking of another user, and 400 without a number', async () => {
        const booking = await buy(rahim);

        expect((await getPast(booking.id, karim)).status).toBe(404);
        expect((await getPast('abc')).status).toBe(400);
        expect((await call('get', '/bookings/past', rahim)).status).toBe(400);
        expect((await call('get', '/bookings/past?after=1')).status).toBe(401);
      });
    });
  });

  describe('the email after the payment (R11.1)', () => {
    const sendDue = () => services.emailOutboxService.sendDue();
    const getRows = () =>
      prisma.emailOutbox.findMany({
        where: { type: 'PURCHASE_CONFIRMATION' },
        orderBy: { id: 'asc' },
      });

    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('has the ticket, and no private numbers', async () => {
      const booking = await buy(rahim, [1, 2]);

      await sendDue();

      expect(mails).toHaveLength(1);
      const [{ to, subject, text }] = mails;
      expect(to).toBe(rahim.email);
      expect(subject).toBe(`Your ticket: ${booking.trip.train.nameEn} (703)`);
      for (const part of [
        `PNR: ${booking.pnr}`,
        'From: Chattogram, Tue, 15 Dec 2026',
        'To: Dhaka, ',
        `Seats: ${booking.seats.map(({ label }) => label).join(', ')}`,
        `Paid: BDT ${(booking.totalPaisa / 100).toLocaleString('en')}`,
        `http://localhost:5173/bookings/${booking.id}/ticket`,
      ]) {
        expect(text).toContain(part);
      }
      expect(text).not.toContain(rahim.nid);
      expect(text).not.toContain(rahim.phone);
    });

    it('is sent once, also after 10 confirmations and 5 runs of the job (R11.4)', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      services.paymentGateways.TEST.finish(tranId, 'PAY');
      await Promise.all(
        Array.from({ length: 10 }, () =>
          services.paymentService.settle(tranId),
        ),
      );

      await Promise.all([sendDue(), sendDue(), sendDue()]);
      waitMs(24 * 60 * MINUTE);
      await sendDue();
      await sendDue();

      expect(mails).toHaveLength(1);
      expect(await getRows()).toMatchObject([
        { status: 'SENT', attempts: 1, lastError: null },
      ]);
    });

    it('is only for paid bookings', async () => {
      await hold(rahim, [1]);
      const other = await hold(rahim, [2]);
      await click(await startPayment(rahim, other), 'FAIL');

      await sendDue();

      expect(await getRows()).toEqual([]);
      expect(mails).toEqual([]);
    });

    it('also comes when the money was late', async () => {
      const booking = await hold(rahim);
      const tranId = await startPayment(rahim, booking);
      waitMs(8.5 * MINUTE);
      await click(tranId, 'PAY_SLOWLY');
      waitMs(2 * MINUTE);
      await services.bookingLifecycle.expireOverdue();
      await services.paymentService.settle(tranId);

      await sendDue();

      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
      expect(mails).toHaveLength(1);
    });

    it('a broken mail server never cancels a ticket, and the next try works', async () => {
      const { send } = mailer;
      mailer.send = async () => {
        throw new Error('connection refused');
      };
      const booking = await buy(rahim);
      await sendDue();
      expect((await read(rahim, booking)).status).toBe('CONFIRMED');
      expect((await check(booking.pnr)).body.result).toBe('VALID');
      expect(await getRows()).toMatchObject([
        { status: 'PENDING', attempts: 1, lastError: 'connection refused' },
      ]);

      mailer.send = send;
      waitMs(MINUTE - 1);
      await sendDue();
      expect(mails).toHaveLength(0);
      waitMs(1);
      await sendDue();

      expect(mails).toHaveLength(1);
      expect(await getRows()).toMatchObject([{ status: 'SENT', attempts: 2 }]);
    });

    it('stops after 5 more tries, with longer and longer waits', async () => {
      mailer.send = jest.fn(async () => {
        throw new Error('no such mailbox');
      });
      await buy(rahim);
      const triedAt = [];
      for (let minute = 0; minute < 600; minute += 1) {
        const before = mailer.send.mock.calls.length;
        await sendDue();
        if (mailer.send.mock.calls.length > before) triedAt.push(minute);
        waitMs(MINUTE);
      }

      expect(triedAt).toEqual([0, 1, 6, 21, 81, 321]);
      expect(await getRows()).toMatchObject([
        { status: 'FAILED', attempts: 6, lastError: 'no such mailbox' },
      ]);
      // The log never has the address of the user.
      expect(JSON.stringify(console.error.mock.calls)).not.toContain('@');
    });

    it('one bad address does not stop the email of another user', async () => {
      const { send } = mailer;
      mailer.send = async (mail) => {
        if (mail.to === rahim.email) throw new Error('no such mailbox');
        await send(mail);
      };
      await buy(rahim, [1]);
      await buy(karim, [2]);

      await sendDue();

      expect(mails.map(({ to }) => to)).toEqual([karim.email]);
    });

    it('is tried again when the server stopped in the middle of a try', async () => {
      await buy(rahim);
      // The server takes the email, and then its power goes off.
      jest
        .spyOn(mailer, 'send')
        .mockImplementationOnce(() => new Promise(() => {}));
      void sendDue();
      while (mailer.send.mock.calls.length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await sendDue();
      expect(mails).toHaveLength(0);

      waitMs(MINUTE);
      await sendDue();

      expect(mails).toHaveLength(1);
    });
  });
});
