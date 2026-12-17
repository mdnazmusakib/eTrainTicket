const { randomUUID } = require('node:crypto');

const request = require('supertest');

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
const { bearer } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;

describe('bookings (R3, R4, R5, R7, R8)', () => {
  let prisma;
  let app;
  let currentTime;
  let rahim;
  let karim;
  // SHOVAN seats of train 703 of tomorrow, and of its trip in six days.
  let tomorrow;
  let inSixDays;

  const waitMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };
  const send = (method, path, user) => {
    const call = request(app)[method](`/api/bookings${path}`);
    return user
      ? call.set('Authorization', bearer(user.id, currentTime))
      : call;
  };

  /** Holds seats. Without changes: seat 1 of the first coach, CGP to DAC, tomorrow. */
  const hold = (user, { numbers = [1], trip = tomorrow, ...change } = {}) =>
    send('post', '', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
      ...change,
    });
  const act = (user, { id }, action) =>
    send('post', `/${id}/${action}`, user)
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
  const setStatus = (id, status) =>
    prisma.booking.update({ where: { id }, data: { status } });

  /** Expects a refusal with this code, and returns the error. */
  function expectRefused({ status, body }, code) {
    expect({ status, code: body.error?.code }).toEqual({ status: 409, code });
    return body.error;
  }
  const expectHeld = ({ status, body }) => {
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.booking;
  };

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    tomorrow = await findCoaches(prisma, 703, TOMORROW, 'SHOVAN');
    inSixDays = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    currentTime = NOON;
    ({ app } = createTestApp({ prisma, now: () => currentTime }));
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('POST /bookings: hold seats (R3.2)', () => {
    it('keeps the seats for 8 minutes', async () => {
      const { status, body } = await hold(rahim, { numbers: [12, 13] });

      expect(status).toBe(201);
      expect(body.booking).toEqual({
        id: expect.any(Number),
        status: 'HELD',
        expiresAt: '2026-12-14T06:08:00.000Z',
        remainingMs: 480_000,
        payRemainingMs: 480_000,
        payment: null,
        paymentProvider: null,
        refunds: [],
        // Only a passenger who stands on the train can get a seat there.
        canUpgrade: false,
        upgradePaisa: 0,
        trip: {
          id: tomorrow.tripId,
          train: {
            number: 703,
            nameEn: expect.any(String),
            nameBn: expect.any(String),
          },
          cancelReason: null,
        },
        class: 'SHOVAN',
        isExtra: false,
        isStanding: false,
        isRefundable: true,
        from: 'CGP',
        to: 'DAC',
        // 15:00 in Dhaka
        departureAt: '2026-12-15T09:00:00.000Z',
        arrivalAt: expect.any(String),
        seats: [12, 13].map((seatNumber) => ({
          label: `KA-${seatNumber}`,
          coachId: tomorrow.coaches[0].id,
          seatNumber,
          // 283 km x 1.35 = 382.05 -> 383 + 20
          farePaisa: 40_300,
          serviceChargePaisa: 2_000,
        })),
        totalPaisa: 80_600,
        // The ticket comes with the payment.
        pnr: null,
        passenger: {
          name: 'Test Passenger',
          nid: '******0000',
          phone: '*******0000',
        },
        // Only a paid journey can be rated (BR-27).
        feedback: { phase: 'NONE', stars: null },
        cancellation: null,
      });
    });

    it('costs the same as the search shows (R9.5)', async () => {
      const { body } = await request(app)
        .get('/api/trips')
        .set('Authorization', bearer(rahim.id, currentTime))
        .query({ from: 'FNN', to: 'LKS', date: TOMORROW });
      const trip = body.trips.find(({ train }) => train.number === 703);
      const shown = trip.classes.find(({ code }) => code === 'SHOVAN');

      const booking = expectHeld(await hold(rahim, { from: 'FNN', to: 'LKS' }));

      expect(booking.totalPaisa).toBe(shown.farePaisa);
      expect(booking.departureAt).toBe(trip.departureAt);
    });

    it('needs a login and a verified email (BR-02)', async () => {
      expect((await hold(null)).status).toBe(401);

      const setVerified = (isVerified) =>
        prisma.user.update({ where: { id: rahim.id }, data: { isVerified } });
      await setVerified(false);
      const { status } = await hold(rahim);
      await setVerified(true);

      expect(status).toBe(403);
    });

    it('answers 404 for a trip that does not exist', async () => {
      expect((await hold(rahim, { tripId: 2_147_483_647 })).status).toBe(404);
    });

    it.each([
      ['no seat', { numbers: [] }, 'seats'],
      ['5 seats', { numbers: [1, 2, 3, 4, 5] }, 'seats'],
      ['the same seat twice', { numbers: [1, 1] }, 'seats'],
      ['a seat number that does not exist', { numbers: [57] }, 'seats'],
      ['seat 0', { numbers: [0] }, 'seats'],
      ['a seat of another class', { class: 'S_CHAIR' }, 'seats'],
      ['the other direction', { from: 'DAC', to: 'CGP' }, 'to'],
      ['a station that is not on the way', { to: 'KUM' }, 'to'],
      ['two equal stations', { to: 'CGP' }, 'to'],
      ['an unknown class', { class: 'VIP' }, 'class'],
      ['a trip number that is too large', { tripId: 2 ** 31 }, 'tripId'],
      ['an own price', { totalPaisa: 1 }, 'totalPaisa'],
    ])('refuses %s', async (_, change, field) => {
      const { status, body } = await hold(rahim, change);

      expect(status).toBe(400);
      expect(body.error.details).toEqual({ [field]: expect.any(String) });
      expect(await prisma.booking.count()).toBe(0);
    });

    it('refuses the seat of another trip', async () => {
      const { status } = await hold(rahim, {
        seats: [{ coachId: inSixDays.coaches[0].id, seatNumber: 1 }],
      });

      expect(status).toBe(400);
    });

    it('allows 10 holds per minute (R15.2)', async () => {
      for (let i = 0; i < 10; i += 1) {
        expect((await hold(rahim, { numbers: [] })).status).toBe(400);
      }

      expect((await hold(rahim)).status).toBe(429);
      expect((await hold(karim)).status).toBe(201);
    });
  });

  describe('one seat, several passengers (R3.3, R8)', () => {
    it('refuses a taken seat, and saves none of the others', async () => {
      await hold(rahim, { numbers: [12] });

      const error = expectRefused(
        await hold(karim, { numbers: [11, 12] }),
        'SEAT_TAKEN',
      );

      expect(error.message).toEqual(expect.any(String));
      expectHeld(await hold(karim, { numbers: [11] }));
    });

    it('sells a seat again for the next part of the route (R8.2)', async () => {
      expectHeld(await hold(rahim, { from: 'CGP', to: 'LKS' }));

      expectRefused(
        await hold(karim, { from: 'FNN', to: 'CML' }),
        'SEAT_TAKEN',
      );
      expectHeld(await hold(karim, { from: 'LKS', to: 'DAC' }));
    });

    it('frees the seat after exactly 8 minutes (R3.4)', async () => {
      const booking = expectHeld(await hold(rahim));

      waitMs(8 * MINUTE - 1);
      expectRefused(await hold(karim), 'SEAT_TAKEN');
      waitMs(1);
      expectHeld(await hold(karim));

      const { body } = await send('get', `/${booking.id}`, rahim);
      expect(body.booking.status).toBe('EXPIRED');
    });
  });

  describe('several holds of one user', () => {
    it('allows them on the same trip', async () => {
      expectHeld(await hold(rahim, { numbers: [1] }));
      expectHeld(await hold(rahim, { numbers: [2] }));
    });

    it('refuses another date of the same train while a hold is active', async () => {
      const first = expectHeld(await hold(rahim));

      expectRefused(
        await hold(rahim, { trip: inSixDays }),
        'HOLD_ON_OTHER_TRAIN',
      );
      await act(rahim, first, 'payments');
      expectRefused(
        await hold(rahim, { trip: inSixDays }),
        'HOLD_ON_OTHER_TRAIN',
      );
    });

    it.each(['release', 'expiry', 'payment'])(
      'allows another trip after the %s',
      async (reason) => {
        const first = expectHeld(await hold(rahim));

        if (reason === 'release') await act(rahim, first, 'release');
        if (reason === 'expiry') waitMs(8 * MINUTE);
        if (reason === 'payment') await markAsPaid(prisma, first.id);

        expectHeld(await hold(rahim, { trip: inSixDays }));
      },
    );
  });

  describe('at most 4 tickets per day (R4, BR-08)', () => {
    it('refuses the fifth ticket', async () => {
      expectHeld(await hold(rahim, { numbers: [1, 2, 3] }));

      expectRefused(await hold(rahim, { numbers: [4, 5] }), 'DAILY_LIMIT');
      expectHeld(await hold(rahim, { numbers: [4] }));
      expectRefused(await hold(rahim, { numbers: [5] }), 'DAILY_LIMIT');
    });

    it('counts paid tickets of other trains too', async () => {
      const paid = expectHeld(await hold(rahim, { numbers: [1, 2, 3] }));
      await markAsPaid(prisma, paid.id);

      expectRefused(
        await hold(rahim, { trip: inSixDays, numbers: [1, 2] }),
        'DAILY_LIMIT',
      );
    });

    it('does not count released or expired tickets', async () => {
      const first = expectHeld(await hold(rahim, { numbers: [1, 2, 3, 4] }));
      await act(rahim, first, 'release');
      expectHeld(await hold(rahim, { numbers: [1, 2, 3, 4] }));
      // The hold, and then the waiting time after an unpaid hold (BR-32).
      waitMs((8 + 5) * MINUTE);

      expectHeld(await hold(rahim, { numbers: [1, 2, 3, 4] }));
    });

    it('counts for the day of the hold, in Bangladesh', async () => {
      // 23:58 in Dhaka.
      currentTime = new Date('2026-12-14T17:58:00Z');
      const first = expectHeld(await hold(rahim, { numbers: [1, 2, 3, 4] }));

      waitMs(2 * MINUTE - 1);
      expectRefused(await hold(rahim, { numbers: [5] }), 'DAILY_LIMIT');
      waitMs(1);
      await act(rahim, first, 'payments');
      expectHeld(await hold(rahim, { numbers: [5, 6, 7, 8] }));
    });
  });

  describe('when the sale is open (R7)', () => {
    it('refuses a trip before its first day of sale, and after the last minute', async () => {
      // 25 December is on sale from the 15th on.
      const trip = { tripId: 0, coaches: [] };
      const { id } = await prisma.trip.findFirstOrThrow({
        where: { train: { number: 703 }, serviceDate: new Date('2026-12-24') },
      });
      trip.tripId = id;
      trip.coaches = await prisma.coach.findMany({
        where: { tripId: id, classCode: 'SHOVAN' },
      });

      currentTime = new Date('2026-12-13T17:59:59.999Z');
      expectRefused(await hold(rahim, { trip }), 'SALE_NOT_OPEN');
      waitMs(1);
      expectHeld(await hold(rahim, { trip }));

      await clearBookings(prisma);
      // 703 leaves Chattogram tomorrow at 15:00.
      currentTime = new Date('2026-12-15T08:29:59.999Z');
      expectHeld(await hold(rahim));
      waitMs(1);
      expectRefused(await hold(karim, { numbers: [2] }), 'SALE_CLOSED');
    });

    it('sells only journeys to the last station until 48 hours before (R7.5, R7.7)', async () => {
      const middle = { trip: inSixDays, from: 'FNN', to: 'LKS' };
      // 703 leaves Chattogram on the 20th at 15:00.
      currentTime = new Date('2026-12-18T08:59:59.999Z');
      expectRefused(await hold(rahim, middle), 'ONLY_TO_LAST_STATION');

      waitMs(1);
      expectHeld(await hold(rahim, middle));
    });

    it('sells only the seats of the boarding station until 48 hours before (R7.2)', async () => {
      // Night train 741 has 18 berths: 3 of them for Laksam.
      const trip = await findCoaches(prisma, 741, IN_SIX_DAYS, 'AC_B');
      const fromLaksam = { trip, from: 'LKS', class: 'AC_B' };
      const first = expectHeld(
        await hold(rahim, { ...fromLaksam, numbers: [1, 2] }),
      );

      expectRefused(
        await hold(karim, { ...fromLaksam, numbers: [3, 4] }),
        'QUOTA_FULL',
      );
      expectHeld(await hold(karim, { ...fromLaksam, numbers: [3] }));
      expectRefused(
        await hold(karim, { ...fromLaksam, numbers: [4] }),
        'QUOTA_FULL',
      );

      // A released seat goes back to its station.
      await act(rahim, first, 'release');
      expectHeld(await hold(karim, { ...fromLaksam, numbers: [4] }));

      // 741 leaves Chattogram on the 20th at 23:30. From 48 hours before, the
      // quotas do not count.
      currentTime = new Date('2026-12-18T17:30:00Z');
      expectHeld(await hold(karim, { ...fromLaksam, numbers: [5, 6, 7] }));
    });

    it('sells nothing before the open pool at a station without seats (R7.4)', async () => {
      const trip = await findCoaches(prisma, 741, IN_SIX_DAYS, 'AC_B');

      expectRefused(
        await hold(rahim, { trip, class: 'AC_B', from: 'BHA' }),
        'QUOTA_FULL',
      );
    });
  });

  describe('POST /bookings/:id/payments (R5, BR-09)', () => {
    it('adds 2 minutes to the time that is left, only once', async () => {
      const booking = expectHeld(await hold(rahim));
      waitMs(2 * MINUTE);

      // 6 minutes are left, so 8 after the click.
      const first = await act(rahim, booking, 'payments');
      expect(first.body.booking).toMatchObject({
        remainingMs: 8 * MINUTE,
        payRemainingMs: 7 * MINUTE,
      });
      waitMs(MINUTE);
      const again = await act(rahim, booking, 'payments');
      // The payment fails, and the user tries again (BR-15).
      const { body } = await request(app)
        .post(`/api/test-gateway/payments/${first.body.paymentUrl.slice(-24)}`)
        .send({ action: 'FAIL' });
      expect(body.returnUrl).toContain(`/bookings/${booking.id}`);
      const afterFailure = await act(rahim, booking, 'payments');

      for (const { status, body } of [first, again, afterFailure]) {
        expect(status).toBe(201);
        expect(body.booking).toMatchObject({
          status: 'PENDING_PAYMENT',
          expiresAt: '2026-12-14T06:10:00.000Z',
        });
      }
    });

    it('keeps the seat until the end of the payment time', async () => {
      const booking = expectHeld(await hold(rahim));
      waitMs(7 * MINUTE);
      await act(rahim, booking, 'payments');

      // 1 + 2 minutes. A seat is never blocked for more than 10 minutes.
      waitMs(3 * MINUTE - 1);
      expectRefused(await hold(karim), 'SEAT_TAKEN');
      waitMs(1);
      expectHeld(await hold(karim));
    });

    it('counts the last millisecond, but not the exact end', async () => {
      const early = expectHeld(await hold(rahim));
      const late = expectHeld(await hold(karim, { numbers: [20] }));
      waitMs(8 * MINUTE - 1);
      expect((await act(rahim, early, 'payments')).status).toBe(201);
      waitMs(1);

      expectRefused(await act(karim, late, 'payments'), 'HOLD_OVER');
    });

    it.each(['CONFIRMED', 'CANCELLED', 'EXPIRED'])(
      'refuses a booking that is %s',
      async (status) => {
        const booking = expectHeld(await hold(rahim));
        await (status === 'CONFIRMED'
          ? markAsPaid(prisma, booking.id)
          : setStatus(booking.id, status));

        expectRefused(await act(rahim, booking, 'payments'), 'HOLD_OVER');
      },
    );
  });

  describe('POST /bookings/:id/release (R3.5)', () => {
    it.each(['hold', 'payment'])(
      'frees the seat during the %s',
      async (step) => {
        const booking = expectHeld(await hold(rahim));
        if (step === 'payment') await act(rahim, booking, 'payments');

        const { status, body } = await act(rahim, booking, 'release');

        expect(status).toBe(200);
        expect(body.booking.status).toBe('CANCELLED');
        expectHeld(await hold(karim));
      },
    );

    it('never cancels a paid ticket, and refuses a second release', async () => {
      const paid = expectHeld(await hold(rahim, { numbers: [1] }));
      await markAsPaid(prisma, paid.id);
      const held = expectHeld(await hold(rahim, { numbers: [2] }));
      await act(rahim, held, 'release');

      expectRefused(await act(rahim, paid, 'release'), 'HOLD_OVER');
      expectRefused(await act(rahim, held, 'release'), 'HOLD_OVER');
    });
  });

  describe('my bookings', () => {
    it('lists only my own, and what is left for today', async () => {
      const first = expectHeld(await hold(rahim, { numbers: [1] }));
      const second = expectHeld(await hold(rahim, { numbers: [2, 3] }));
      await hold(karim, { numbers: [4] });

      const { status, body } = await send('get', '', rahim);

      expect(status).toBe(200);
      expect(body).toEqual({
        open: [first, second],
        upcoming: [],
        past: [],
        hasMorePast: false,
        ticketsLeftToday: 1,
      });
    });

    it('hides the booking of another user', async () => {
      const booking = expectHeld(await hold(rahim));

      for (const answer of [
        await send('get', `/${booking.id}`, karim),
        await act(karim, booking, 'payments'),
        await act(karim, booking, 'release'),
      ]) {
        expect(answer.status).toBe(404);
      }
      const { body } = await send('get', `/${booking.id}`, rahim);
      expect(body.booking).toEqual(booking);
    });

    it('answers 401 without a login and 400 for a wrong number', async () => {
      expect((await send('get', '')).status).toBe(401);
      expect((await send('get', '/1')).status).toBe(401);
      expect((await send('post', '/1/release')).status).toBe(401);
      expect((await send('get', '/abc', rahim)).status).toBe(400);
      expect((await send('get', '/99999999999', rahim)).status).toBe(400);
    });
  });
});
