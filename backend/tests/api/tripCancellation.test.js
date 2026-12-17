const { randomUUID } = require('node:crypto');
const { setTimeout } = require('node:timers/promises');

const request = require('supertest');

const {
  IN_SIX_DAYS,
  NOON,
  findCoaches,
  insertPassengers,
  prepareTrips,
} = require('../helpers/bookings');
const { createMemoryCacheStore } = require('../helpers/cacheStores');
const { createTestApp } = require('../helpers/testApp');
const {
  clearBookings,
  clearReferenceData,
  createTestClient,
} = require('../helpers/testDatabase');
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const REASON = 'Flood near Feni';
/** One SHOVAN ticket from CGP to DAC, with the service charge. */
const ONE_TICKET = 40_300;

describe('the railway cancels a trip (R22.11)', () => {
  let prisma;
  let app;
  let services;
  let mails;
  let currentTime;
  let admin;
  let rahim;
  let karim;
  let trip;
  let departureAt;

  const call = (method, path, user) => {
    const sent = request(app)[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  const hold = (user, numbers) =>
    call('post', '/bookings', user).send({
      tripId: trip.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
    });
  async function startPayment(user, id) {
    const { body } = await call('post', `/bookings/${id}/payments`, user)
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
    return body.paymentUrl.split('/').at(-1);
  }
  const pay = (tranId) =>
    request(app)
      .post(`/api/test-gateway/payments/${tranId}`)
      .send({ action: 'PAY' });
  const read = async (user, id) =>
    (await call('get', `/bookings/${id}`, user)).body.booking;
  async function buy(user, numbers) {
    const { status, body } = await hold(user, numbers);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    await pay(await startPayment(user, body.booking.id));
    return body.booking.id;
  }

  const cancelTrip = (reason = REASON, user = admin, id = trip.tripId) =>
    call('post', `/admin/trips/${id}/cancel`, user).send({ reason });
  const findTrip = (query = `date=${IN_SIX_DAYS}&train=703`, user = admin) =>
    call('get', `/admin/trips?${query}`, user);
  const search = async () =>
    (
      await call('get', `/trips?from=CGP&to=DAC&date=${IN_SIX_DAYS}`, rahim)
    ).body.trips.find(({ id }) => id === trip.tripId);
  const getRefunds = () =>
    prisma.refund.findMany({
      orderBy: { id: 'asc' },
      select: {
        reason: true,
        amountPaisa: true,
        deductionPaisa: true,
        status: true,
      },
    });
  /** Until one question to the database waits for a lock. Without a lock, it fails. */
  async function waitForBlockedQuery() {
    for (let i = 0; i < 250; i += 1) {
      const [{ count }] = await prisma.$queryRaw`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      if (count > 0) {
        return;
      }
      await setTimeout(20);
    }
    throw new Error('Nobody waits for the lock of the trip.');
  }
  const FULL_REFUND = {
    reason: 'CANCELLED_BY_RAILWAY',
    amountPaisa: ONE_TICKET,
    deductionPaisa: 0,
    status: 'PENDING',
  };

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    admin = await insertUser(prisma, { ...PEOPLE.KARIM, role: 'ADMIN' });
    trip = await findCoaches(prisma, 703, IN_SIX_DAYS, 'SHOVAN');
    ({ departureAt } = await prisma.trip.findUnique({
      where: { id: trip.tripId },
    }));
  });

  beforeEach(async () => {
    await clearBookings(prisma);
    await prisma.smsLog.deleteMany();
    await prisma.trip.updateMany({
      data: {
        specialOccasion: false,
        cancelledAt: null,
        cancelReason: null,
        cancelledById: null,
      },
    });
    currentTime = NOON;
    ({ app, services, mails } = createTestApp({
      prisma,
      now: () => currentTime,
      // A real cache: the search must be right also with saved trips.
      cacheStore: createMemoryCacheStore(),
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('GET /admin/trips', () => {
    it('shows the admin who loses something', async () => {
      await buy(rahim, [1, 2]);
      await hold(karim, [3]);

      const { status, body } = await findTrip();

      expect(status).toBe(200);
      expect(body.trip).toEqual({
        id: trip.tripId,
        train: { number: 703, nameEn: expect.any(String) },
        from: expect.any(String),
        to: expect.any(String),
        departureAt: departureAt.toISOString(),
        hasLeft: false,
        cancellation: null,
        paidBookings: 1,
        paidSeats: 2,
        paidPaisa: 2 * ONE_TICKET,
        holds: 1,
      });
    });

    it.each([
      ['a train that does not run', `date=${IN_SIX_DAYS}&train=9999`, 404],
      ['no date', 'train=703', 400],
      ['a date that does not exist', 'date=2026-02-30&train=703', 400],
      ['a train that is no number', `date=${IN_SIX_DAYS}&train=7x`, 400],
    ])('refuses %s', async (_, query, expected) => {
      expect((await findTrip(query)).status).toBe(expected);
    });
  });

  describe('POST /admin/trips/:id/cancel', () => {
    it('gives everybody 100% back, also the service charge, and ends unpaid holds', async () => {
      const paid = await buy(rahim, [1]);
      const held = (await hold(karim, [3])).body.booking.id;

      const { status, body } = await cancelTrip();

      expect(status).toBe(200);
      expect(body.trip).toMatchObject({
        cancellation: {
          at: NOON.toISOString(),
          reason: REASON,
          by: PEOPLE.KARIM.name,
        },
        paidBookings: 0,
        holds: 0,
      });
      expect(await getRefunds()).toEqual([FULL_REFUND]);
      expect(await read(rahim, paid)).toMatchObject({
        status: 'CANCELLED',
        trip: { cancelReason: REASON },
        refunds: [{ reason: 'CANCELLED_BY_RAILWAY', amountPaisa: ONE_TICKET }],
      });
      expect((await read(karim, held)).status).toBe('CANCELLED');
      expect(await prisma.seatReservation.count()).toBe(0);
    });

    it('gives the daily limit back, and nobody must wait for another train', async () => {
      await buy(rahim, [1, 2, 3, 4]);
      await cancelTrip();

      const { body } = await call('get', '/bookings', rahim);

      expect(body.ticketsLeftToday).toBe(4);
      expect(body.upcoming).toEqual([]);
      expect(body.past).toHaveLength(1);
    });

    it('also gives 100% back for a holiday train', async () => {
      await buy(rahim, [1]);
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { specialOccasion: true },
      });

      await cancelTrip();

      expect(await getRefunds()).toEqual([FULL_REFUND]);
    });

    it('does not change a ticket that the user had cancelled before', async () => {
      const id = await buy(rahim, [1]);
      await call('post', `/bookings/${id}/cancel/code`, rahim);
      const sms = (await call('get', '/sms', rahim)).body.messages[0].text;
      await call('post', `/bookings/${id}/cancel`, rahim).send({
        code: sms.match(/\b\d{6}\b/)[0],
        refundPaisa: 34_470,
      });

      await cancelTrip();

      expect(await getRefunds()).toEqual([
        expect.objectContaining({
          reason: 'CANCELLED_BY_USER',
          amountPaisa: 34_470,
        }),
      ]);
    });

    it('tells the passenger by email and SMS, and pays after 10 minutes', async () => {
      const id = await buy(rahim, [1]);
      await services.emailOutboxService.sendDue();
      mails.length = 0;

      await cancelTrip();
      await services.emailOutboxService.sendDue();

      expect(mails).toHaveLength(1);
      expect(mails[0].to).toBe(rahim.email);
      expect(mails[0].subject).toMatch(/^Your train is cancelled/);
      expect(mails[0].text).toContain(`Reason: ${REASON}`);
      expect(mails[0].text).toContain('BDT 403');
      const { messages } = (await call('get', '/sms', rahim)).body;
      expect(messages).toHaveLength(1);
      expect(messages[0].text).toContain(REASON);
      expect(messages[0].text).toContain('BDT 403');

      currentTime = new Date(NOON.getTime() + 10 * MINUTE);
      await services.refundService.payDue();
      expect((await read(rahim, id)).refunds[0].status).toBe('PAID');

      // No "How was your journey?" for a train that did not run.
      currentTime = new Date(departureAt.getTime() + 48 * HOUR);
      await services.emailOutboxService.sendDue();
      expect(mails.map(({ subject }) => subject)).toEqual([
        expect.stringMatching(/^Your train is cancelled/),
        expect.stringMatching(/^Your refund is paid: BDT 403/),
      ]);
    });

    it('changes nothing when it is called again, also at the same moment', async () => {
      await buy(rahim, [1]);

      const answers = await Promise.all([
        cancelTrip('First reason'),
        cancelTrip('Second reason'),
        cancelTrip('Third reason'),
      ]);
      const later = await cancelTrip('Another reason');

      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
      const reasons = [...answers, later].map(
        ({ body }) => body.trip.cancellation.reason,
      );
      expect(new Set(reasons).size).toBe(1);
      expect(reasons[0]).not.toBe('Another reason');
      expect(await getRefunds()).toEqual([FULL_REFUND]);
      expect(await prisma.smsLog.count()).toBe(1);
    });

    it('is possible until the train leaves its first station, and not later', async () => {
      const id = await buy(rahim, [1]);

      currentTime = departureAt;
      const late = await cancelTrip();
      expect([late.status, late.body.error.code]).toEqual([
        409,
        'TRIP_HAS_LEFT',
      ]);
      expect((await read(rahim, id)).status).toBe('CONFIRMED');
      expect((await findTrip()).body.trip.hasLeft).toBe(true);

      currentTime = new Date(departureAt.getTime() - 1);
      expect((await cancelTrip()).status).toBe(200);
    });

    it.each([
      ['no reason', undefined],
      ['a reason that says nothing', '  a  '],
      ['a very long reason', 'a'.repeat(201)],
    ])('refuses %s', async (_, reason) => {
      const { status } = await call(
        'post',
        `/admin/trips/${trip.tripId}/cancel`,
        admin,
      ).send({ reason });

      expect(status).toBe(400);
      expect((await findTrip()).body.trip.cancellation).toBeNull();
    });

    it('answers 404 for an unknown trip', async () => {
      expect((await cancelTrip(REASON, admin, 99_999_999)).status).toBe(404);
    });
  });

  describe('who may do it', () => {
    it('answers 401 for guests', async () => {
      expect((await findTrip(undefined, null)).status).toBe(401);
      expect((await cancelTrip(REASON, null)).status).toBe(401);
    });

    it.each(['USER', 'ORGANIZER', 'COUNTER_STAFF', 'TTE'])(
      'answers 403 for %s',
      async (role) => {
        await prisma.user.update({ where: { id: karim.id }, data: { role } });

        const answers = [await findTrip(undefined, karim)];
        answers.push(await cancelTrip(REASON, karim));
        await prisma.user.update({
          where: { id: karim.id },
          data: { role: 'USER' },
        });

        expect(answers.map(({ status }) => status)).toEqual([403, 403]);
        expect((await findTrip()).body.trip.cancellation).toBeNull();
      },
    );
  });

  describe('after the cancellation', () => {
    it('the search shows the train as cancelled, without the old cache', async () => {
      expect(await search()).toMatchObject({ isCancelled: false });

      await cancelTrip();

      const found = await search();
      expect(found.isCancelled).toBe(true);
      expect(found.classes.every(({ freeSeats }) => freeSeats === 0)).toBe(
        true,
      );
    });

    it('nobody can hold a seat, and the seat page knows why', async () => {
      await cancelTrip();

      const { status, body } = await hold(rahim, [1]);
      const map = await call(
        'get',
        `/trips/${trip.tripId}/seat-map?from=CGP&to=DAC&class=SHOVAN`,
        rahim,
      );

      expect([status, body.error.code]).toEqual([409, 'SALE_CANCELLED']);
      expect(map.body.seatMap.phase).toBe('CANCELLED');
    });

    it('gives money back that comes later, in full', async () => {
      const { id } = (await hold(rahim, [1])).body.booking;
      const tranId = await startPayment(rahim, id);
      await cancelTrip();

      await pay(tranId);

      expect((await read(rahim, id)).status).toBe('CANCELLED');
      expect(await getRefunds()).toEqual([FULL_REFUND]);
    });
  });

  describe('problems', () => {
    it('sells no ticket while the cancellation is running', async () => {
      let holding;
      // Another transaction cancels the trip, and is not finished yet. The hold
      // has already checked the sale, and must ask again.
      await prisma.$transaction(
        async (tx) => {
          await tx.trip.update({
            where: { id: trip.tripId },
            data: { cancelledAt: NOON, cancelReason: REASON },
          });
          holding = hold(rahim, [1]).then((answer) => answer);
          await waitForBlockedQuery();
        },
        { timeout: 20_000 },
      );

      const { status, body } = await holding;
      expect([status, body.error?.code]).toEqual([409, 'SALE_CANCELLED']);
      expect(await prisma.booking.count()).toBe(0);
    });

    it('confirms no payment while the cancellation is running', async () => {
      const { id } = (await hold(rahim, [1])).body.booking;
      const tranId = await startPayment(rahim, id);
      let paying;
      await prisma.$transaction(
        async (tx) => {
          await tx.trip.update({
            where: { id: trip.tripId },
            data: { cancelledAt: NOON, cancelReason: REASON },
          });
          paying = pay(tranId).then((answer) => answer);
          await waitForBlockedQuery();
        },
        { timeout: 20_000 },
      );
      await paying;

      expect((await read(rahim, id)).pnr).toBeNull();
      expect(await getRefunds()).toEqual([FULL_REFUND]);
    });

    it('the job goes on when the server stopped in the middle', async () => {
      const id = await buy(rahim, [1]);
      const { pnr } = await read(rahim, id);
      // Only the first step was done.
      await prisma.trip.update({
        where: { id: trip.tripId },
        data: { cancelledAt: NOON, cancelReason: REASON },
      });
      expect((await call('get', `/tickets/${pnr}`, rahim)).body.result).toBe(
        'CANCELLED',
      );

      await services.tripCancellationService.cancelBookings();
      await services.tripCancellationService.cancelBookings();

      expect((await read(rahim, id)).status).toBe('CANCELLED');
      expect(await getRefunds()).toEqual([FULL_REFUND]);
    });

    it('one broken booking does not stop the others, and the job tries it again', async () => {
      const first = await buy(rahim, [1]);
      const second = await buy(karim, [2]);
      jest.spyOn(console, 'error').mockImplementation(() => {});
      // A refund that is already there. So the new one fails, after the booking was
      // changed in the same transaction.
      const payment = await prisma.payment.findFirst({
        where: { bookingId: first },
      });
      const broken = await prisma.refund.create({
        data: {
          paymentId: payment.id,
          reason: 'SECOND_PAYMENT',
          amountPaisa: 1,
          createdAt: NOON,
        },
      });

      const { status, body } = await cancelTrip();

      expect([status, body.trip.paidBookings]).toEqual([200, 1]);
      // All or nothing: no cancelled ticket without a refund.
      expect((await read(rahim, first)).status).toBe('CONFIRMED');
      expect((await read(karim, second)).status).toBe('CANCELLED');

      await prisma.refund.delete({ where: { id: broken.id } });
      await services.tripCancellationService.cancelBookings();
      expect((await read(rahim, first)).status).toBe('CANCELLED');
      expect(await getRefunds()).toEqual([FULL_REFUND, FULL_REFUND]);
    });
  });
});
