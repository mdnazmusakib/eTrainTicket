const { randomUUID } = require('node:crypto');
const { setTimeout } = require('node:timers/promises');

const request = require('supertest');

const bookingRepository = require('../../src/repositories/booking.repository');
const trainRepository = require('../../src/repositories/train.repository');
const { generateTrips } = require('../../src/services/tripGeneration.service');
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
const { PEOPLE, bearer, insertUser } = require('../helpers/testUsers');

jest.setTimeout(60_000);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PATH = '/organizer/extra-coaches';
/** 283 km x 1.35 = 382.05 -> 383, + 20 service charge. */
const NORMAL_PRICE = 40_300;
/** 382.05 + 20% = 458.46 -> 459, + 20 service charge. */
const XTRA_PRICE = 47_900;
const date = (text) => new Date(`${text}T00:00:00Z`);

describe('XTRA coaches (R25, BR-40, BR-43)', () => {
  let prisma;
  let app;
  let services;
  let currentTime;
  let organizer;
  let staff;
  let rahim;
  let karim;

  const call = (method, path, user = organizer) => {
    const sent = request(app)[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  const add = (change, user) =>
    call('post', PATH, user).send({
      trainNumber: 703,
      class: 'SHOVAN',
      coachCount: 1,
      firstDate: TOMORROW,
      lastDate: TOMORROW,
      ...change,
    });
  /** Adds coaches and returns the new plan. */
  async function addPlan(change) {
    const { status, body } = await add(change);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.plans.reduce((a, b) => (a.id > b.id ? a : b));
  }
  const remove = (id) => call('delete', `${PATH}/${id}`);
  const listPlans = async () => (await call('get', PATH)).body.plans;

  /** The XTRA coaches that are on a train now. */
  async function readExtraCoaches(number, day) {
    const coaches = await prisma.coach.findMany({
      where: {
        planId: { not: null },
        removedAt: null,
        trip: { serviceDate: date(day), train: { number } },
      },
      orderBy: { position: 'asc' },
    });
    return coaches;
  }
  const readNames = async (number, day) =>
    (await readExtraCoaches(number, day)).map(({ code }) => code);

  const hold = (user, coachId, numbers = [1], change = {}) =>
    call('post', '/bookings', user).send({
      tripId: change.tripId,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({ coachId, seatNumber })),
      ...change,
    });
  async function holdIn(user, coach, numbers, change) {
    const { status, body } = await hold(user, coach.id, numbers, {
      tripId: coach.tripId,
      ...change,
    });
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.booking;
  }
  const search = async (day = TOMORROW) =>
    (
      await call('get', `/trips?from=CGP&to=DAC&date=${day}`, rahim)
    ).body.trips.find(({ train }) => train.number === 703);
  const linesOf = ({ classes }) =>
    classes.filter(({ code }) => code === 'SHOVAN');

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
    throw new Error('Nobody waits for the lock.');
  }

  beforeAll(async () => {
    prisma = createTestClient();
    await prepareTrips(prisma);
    [rahim, karim] = await insertPassengers(prisma, 2);
    organizer = await insertUser(prisma, {
      ...PEOPLE.KARIM,
      role: 'ORGANIZER',
    });
    staff = {
      USER: rahim,
      COUNTER_STAFF: await insertUser(prisma, {
        ...PEOPLE.RAHIM,
        role: 'COUNTER_STAFF',
      }),
      TTE: await insertUser(prisma, {
        name: 'Test Examiner',
        email: 'tte@example.com',
        phone: '01912345678',
        nid: '7000000000',
        role: 'TTE',
      }),
    };
  });

  beforeEach(async () => {
    currentTime = NOON;
    ({ app, services } = createTestApp({ prisma, now: () => currentTime }));
    await clearBookings(prisma);
    await prisma.coach.deleteMany({ where: { planId: { not: null } } });
    await prisma.extraCoachPlan.deleteMany();
    await prisma.trip.updateMany({
      data: { cancelledAt: null, cancelReason: null, cancelledById: null },
    });
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('who may do it', () => {
    const ADDRESSES = [
      ['get', PATH],
      ['post', PATH],
      ['delete', `${PATH}/1`],
      ['get', '/organizer/trips'],
      ['post', '/organizer/trips/1/cancel'],
    ];

    it.each(ADDRESSES)('%s %s needs a login', async (method, path) => {
      expect((await call(method, path, null)).status).toBe(401);
    });

    it.each(['USER', 'COUNTER_STAFF', 'TTE'])(
      '%s may not use any of them',
      async (role) => {
        for (const [method, path] of ADDRESSES) {
          expect((await call(method, path, staff[role])).status).toBe(403);
        }
      },
    );
  });

  describe('adding', () => {
    it('adds them to every day of the period, with names and seats', async () => {
      const plan = await addPlan({
        coachCount: 2,
        firstDate: TOMORROW,
        lastDate: '2026-12-17',
      });

      expect(plan).toEqual({
        id: expect.any(Number),
        train: { number: 703, nameEn: expect.any(String) },
        class: 'SHOVAN',
        coachCount: 2,
        firstDate: TOMORROW,
        lastDate: '2026-12-17',
        isRemoved: false,
        codes: ['XTRA-KA', 'XTRA-KHA'],
        busyDates: [],
      });
      for (const day of [TOMORROW, '2026-12-16', '2026-12-17']) {
        expect(await readExtraCoaches(703, day)).toMatchObject([
          { code: 'XTRA-KA', classCode: 'SHOVAN', seatCount: 56 },
          { code: 'XTRA-KHA', classCode: 'SHOVAN', seatCount: 56 },
        ]);
      }
      expect(await readNames(703, '2026-12-14')).toEqual([]);
      expect(await readNames(703, '2026-12-18')).toEqual([]);
      expect(await readNames(741, TOMORROW)).toEqual([]);
    });

    it.each([
      ['trainNumber', { trainNumber: 999 }],
      ['trainNumber', { trainNumber: '703' }],
      ['class', { class: 'VIP' }],
      ['coachCount', { coachCount: 0 }],
      ['coachCount', { coachCount: 6 }],
      ['coachCount', { coachCount: 1.5 }],
      ['firstDate', { firstDate: 'tomorrow' }],
      ['firstDate', { firstDate: '2026-12-13' }],
      ['lastDate', { lastDate: '2026-12-14' }],
      // 31 days
      ['lastDate', { lastDate: '2027-01-14' }],
      ['price', { price: 1 }],
      // 701 does not run on Mondays.
      [
        'lastDate',
        { trainNumber: 701, firstDate: '2026-12-21', lastDate: '2026-12-21' },
      ],
    ])('answers 400 for a wrong %s: %j', async (field, change) => {
      const { status, body } = await add(change);

      expect(status).toBe(400);
      expect(body.error.details).toHaveProperty(field);
      expect(await listPlans()).toEqual([]);
    });

    it('allows a period of 30 days', async () => {
      await addPlan({ lastDate: '2027-01-13' });
    });

    it('refuses berths on a day train, and allows them on a night train (R6.2)', async () => {
      const { status, body } = await add({ class: 'AC_B' });
      expect(status).toBe(400);
      expect(body.error.details.class).toMatch(/night trains/);

      await addPlan({ class: 'AC_B', trainNumber: 741 });
      expect(await readExtraCoaches(741, TOMORROW)).toMatchObject([
        { classCode: 'AC_B', seatCount: 18 },
      ]);
    });

    it('allows at most 5 on one day, all classes together', async () => {
      await addPlan({ coachCount: 3, lastDate: '2026-12-16' });
      await addPlan({
        coachCount: 2,
        class: 'AC_S',
        firstDate: '2026-12-16',
        lastDate: '2026-12-17',
      });

      const { status, body } = await add({ lastDate: '2026-12-17' });

      expect(status).toBe(409);
      expect(body.error.code).toBe('TOO_MANY_EXTRA_COACHES');
      expect(body.error.message).toMatch(/2026-12-16.*5/);
      expect(await readNames(703, TOMORROW)).toHaveLength(3);
      expect(await readNames(703, '2026-12-16')).toEqual([
        'XTRA-KA',
        'XTRA-KHA',
        'XTRA-GA',
        'XTRA-GHA',
        'XTRA-UMA',
      ]);
    });

    it('also counts on days that have no trip yet', async () => {
      const far = { firstDate: '2027-01-10', lastDate: '2027-01-12' };
      await addPlan({ ...far, coachCount: 4 });

      expect((await add({ ...far, coachCount: 2 })).status).toBe(409);
      await addPlan({ ...far, coachCount: 1 });
    });

    it('two organizers at the same moment stay below 6', async () => {
      const answers = await Promise.all([
        add({ coachCount: 3 }),
        add({ coachCount: 3 }),
      ]);

      expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await readNames(703, TOMORROW)).toHaveLength(3);
    });

    it('is too late when the train of the first day has left', async () => {
      // 703 leaves at 15:00.
      currentTime = new Date('2026-12-14T09:00:00Z');
      const today = { firstDate: '2026-12-14', lastDate: '2026-12-14' };

      const { status, body } = await add(today);
      expect(status).toBe(409);
      expect(body.error.code).toBe('TRIP_HAS_LEFT');

      currentTime = new Date(currentTime.getTime() - 1);
      await addPlan(today);
    });
  });

  describe('days that are not on sale yet', () => {
    const NEW_DAY = '2026-12-26';
    const removeNewDay = () =>
      prisma.trip.deleteMany({ where: { serviceDate: date(NEW_DAY) } });
    beforeEach(removeNewDay);
    afterEach(removeNewDay);
    const runJob = () => generateTrips(prisma, new Date(NOON.getTime() + DAY));

    it('get their XTRA coaches when the job creates the trip', async () => {
      const period = { firstDate: '2026-12-25', lastDate: NEW_DAY };
      await addPlan({ ...period, coachCount: 2 });
      await addPlan({ ...period, class: 'S_CHAIR' });
      const ended = await addPlan({ ...period, class: 'AC_S' });
      await remove(ended.id);

      await runJob();

      expect(await readExtraCoaches(703, NEW_DAY)).toMatchObject([
        { code: 'XTRA-KA', classCode: 'SHOVAN' },
        { code: 'XTRA-KHA', classCode: 'SHOVAN' },
        { code: 'XTRA-GA', classCode: 'S_CHAIR' },
      ]);
      expect(await readNames(741, NEW_DAY)).toEqual([]);
    });

    it('also when the organizer adds them while the job is running', async () => {
      const train = await prisma.train.findUnique({ where: { number: 703 } });
      let adding;
      await prisma.$transaction(async (tx) => {
        // The job has read the plans, and creates the trip.
        await trainRepository.lockForTripGeneration(tx, [train.id]);
        adding = add({ firstDate: NEW_DAY, lastDate: NEW_DAY }).then(
          (answer) => answer,
        );
        await waitForBlockedQuery();
        await tx.trip.create({
          data: {
            trainId: train.id,
            serviceDate: date(NEW_DAY),
            departureAt: new Date(`${NEW_DAY}T09:00:00Z`),
          },
        });
      });

      expect((await adding).status).toBe(201);
      expect(await readNames(703, NEW_DAY)).toEqual(['XTRA-KA']);
    });
  });

  describe('buying', () => {
    let coach;
    beforeEach(async () => {
      await addPlan({ coachCount: 1, lastDate: IN_SIX_DAYS });
      [coach] = await readExtraCoaches(703, TOMORROW);
    });

    it('shows them as their own line, with their own price', async () => {
      expect(linesOf(await search())).toEqual([
        {
          code: 'SHOVAN',
          isExtra: false,
          farePaisa: NORMAL_PRICE,
          freeSeats: 6 * 56,
        },
        {
          code: 'SHOVAN',
          isExtra: true,
          farePaisa: XTRA_PRICE,
          freeSeats: 56,
        },
      ]);
    });

    it('a booking takes seats only from its own line', async () => {
      await holdIn(rahim, coach, [1, 2]);
      const { tripId, coaches } = await findCoaches(
        prisma,
        703,
        TOMORROW,
        'SHOVAN',
      );
      await holdIn(karim, { ...coaches[0], tripId }, [1]);

      const free = linesOf(await search()).map(({ freeSeats }) => freeSeats);
      expect(free).toEqual([6 * 56 - 1, 56 - 2]);
    });

    it('the seat page shows the normal or the XTRA coaches, and says if money comes back', async () => {
      const ask = async (change) =>
        (
          await call('get', `/trips/${coach.tripId}/seat-map`, rahim).query({
            from: 'CGP',
            to: 'DAC',
            class: 'SHOVAN',
            ...change,
          })
        ).body;

      const normal = (await ask()).seatMap;
      expect(normal.coaches).toHaveLength(6);
      expect(normal.isRefundable).toBe(true);
      const extra = (await ask({ xtra: 'true' })).seatMap;
      expect(extra.coaches.map(({ code }) => code)).toEqual(['XTRA-KA']);
      expect(extra.isRefundable).toBe(false);
      expect(linesOf(extra).map(({ farePaisa }) => farePaisa)).toEqual([
        NORMAL_PRICE,
        XTRA_PRICE,
      ]);
      expect((await ask({ xtra: 'yes' })).error.details).toHaveProperty('xtra');
      // This class has no XTRA coach.
      expect(
        (await ask({ xtra: 'true', class: 'AC_S' })).error.details,
      ).toHaveProperty('class');
    });

    it('costs the higher price, and cannot be cancelled', async () => {
      const held = await holdIn(rahim, coach, [1]);
      expect(held).toMatchObject({
        isExtra: true,
        isRefundable: false,
        totalPaisa: XTRA_PRICE,
        seats: [{ label: 'XTRA-KA-1' }],
      });
      await markAsPaid(prisma, held.id);

      const { body } = await call('get', `/bookings/${held.id}`, rahim);
      expect(body.booking.cancellation.phase).toBe('NO_REFUNDS');
      const { status } = await call(
        'post',
        `/bookings/${held.id}/cancel/code`,
        rahim,
      );
      expect(status).toBe(409);
    });

    it('a normal seat on the same train keeps its price, and can be cancelled', async () => {
      const { tripId, coaches } = await findCoaches(
        prisma,
        703,
        TOMORROW,
        'SHOVAN',
      );
      const held = await holdIn(rahim, { ...coaches[0], tripId }, [1]);
      expect(held).toMatchObject({
        isExtra: false,
        isRefundable: true,
        totalPaisa: NORMAL_PRICE,
      });
      await markAsPaid(prisma, held.id);

      const { body } = await call('get', `/bookings/${held.id}`, rahim);
      expect(body.booking.cancellation.phase).toBe('OPEN');
    });

    it('refuses normal and XTRA seats in one booking', async () => {
      const { tripId, coaches } = await findCoaches(
        prisma,
        703,
        TOMORROW,
        'SHOVAN',
      );
      const { status, body } = await hold(rahim, null, [], {
        tripId,
        seats: [
          { coachId: coaches[0].id, seatNumber: 1 },
          { coachId: coach.id, seatNumber: 1 },
        ],
      });

      expect(status).toBe(400);
      expect(body.error.details.seats).toMatch(/XTRA/);
    });

    it('more than 48 hours before, they have their own station seats (BR-18)', async () => {
      const [far] = await readExtraCoaches(703, IN_SIX_DAYS);
      const before = linesOf(await search(IN_SIX_DAYS));
      const normalQuota = before[0].freeSeats;
      const extraQuota = before[1].freeSeats;
      expect(extraQuota).toBeGreaterThan(0);
      expect(extraQuota).toBeLessThan(56);

      const { id } = await holdIn(rahim, far, [1, 2]);

      const after = linesOf(await search(IN_SIX_DAYS));
      expect(after.map(({ freeSeats }) => freeSeats)).toEqual([
        normalQuota,
        extraQuota - 2,
      ]);
      expect(await prisma.quotaAllocation.findMany()).toMatchObject([
        { isExtra: true, total: extraQuota, used: 2 },
      ]);

      await call('post', `/bookings/${id}/release`, rahim);
      expect(await prisma.quotaAllocation.findMany()).toMatchObject([
        { isExtra: true, used: 0 },
      ]);
    });

    it('a second XTRA coach makes the station seats more, also after the first sale', async () => {
      const [far] = await readExtraCoaches(703, IN_SIX_DAYS);
      await holdIn(rahim, far, [1]);
      const before = linesOf(await search(IN_SIX_DAYS))[1].freeSeats;

      await addPlan({ firstDate: IN_SIX_DAYS, lastDate: IN_SIX_DAYS });

      const after = linesOf(await search(IN_SIX_DAYS))[1].freeSeats;
      expect(after).toBeGreaterThan(before);
      await prisma.quotaAllocation.updateMany({ data: { used: before + 1 } });
      // The saved total is old now. The hold must use the new one.
      await holdIn(karim, far, [2]);
    });
  });

  describe('removing', () => {
    let plan;
    beforeEach(async () => {
      plan = await addPlan({ lastDate: '2026-12-16' });
    });

    it('takes them from every day when nobody has a seat', async () => {
      const { status, body } = await remove(plan.id);

      expect(status).toBe(200);
      expect(body).toEqual({ removedCoaches: 2, keptCoaches: 0, plans: [] });
      expect(await readNames(703, TOMORROW)).toEqual([]);
      expect(linesOf(await search())).toHaveLength(1);
      // The name is free again.
      await addPlan();
      expect(await readNames(703, TOMORROW)).toEqual(['XTRA-KA']);
    });

    it('keeps them on days with passengers, until these are gone', async () => {
      const [coach] = await readExtraCoaches(703, TOMORROW);
      const { id } = await holdIn(rahim, coach, [1]);

      const { body } = await remove(plan.id);

      expect(body).toMatchObject({ removedCoaches: 1, keptCoaches: 1 });
      expect(body.plans).toMatchObject([
        { id: plan.id, isRemoved: true, busyDates: [TOMORROW] },
      ]);
      expect(await readNames(703, TOMORROW)).toEqual(['XTRA-KA']);
      expect(await readNames(703, '2026-12-16')).toEqual([]);

      await call('post', `/bookings/${id}/release`, rahim);
      expect((await remove(plan.id)).body).toEqual({
        removedCoaches: 1,
        keptCoaches: 0,
        plans: [],
      });
    });

    it('a hold that is over does not stop it', async () => {
      const [coach] = await readExtraCoaches(703, TOMORROW);
      await holdIn(rahim, coach, [1]);
      currentTime = new Date(NOON.getTime() + 8 * MINUTE);

      expect((await remove(plan.id)).body.keptCoaches).toBe(0);
    });

    it('never changes a train that has left', async () => {
      // 703 of tomorrow leaves at 15:00.
      currentTime = new Date(`${TOMORROW}T09:00:00Z`);

      expect((await remove(plan.id)).body.removedCoaches).toBe(1);
      expect(await readNames(703, TOMORROW)).toEqual(['XTRA-KA']);
    });

    it('answers 404 for an unknown number, and 400 for a wrong one', async () => {
      expect((await remove(2_000_000_000)).status).toBe(404);
      expect((await remove('abc')).status).toBe(400);
    });

    it('a buyer who waits for the removal gets no seat', async () => {
      const [coach] = await readExtraCoaches(703, TOMORROW);
      let holding;
      await prisma.$transaction(async (tx) => {
        await tx.coach.update({
          where: { id: coach.id },
          data: { removedAt: NOON },
        });
        // This buyer still sees the coach.
        holding = hold(rahim, coach.id, [1], { tripId: coach.tripId }).then(
          (answer) => answer,
        );
        await waitForBlockedQuery();
      });

      const { status, body } = await holding;
      expect(status).toBe(409);
      expect(body.error.code).toBe('COACH_REMOVED');
      expect(await prisma.booking.count()).toBe(0);
    });

    it('the removal waits for a buyer, and then keeps the coach', async () => {
      const [coach] = await readExtraCoaches(703, TOMORROW);
      let removing;
      await prisma.$transaction(async (tx) => {
        await bookingRepository.lockCoaches(tx, [coach.id]);
        removing = remove(plan.id).then((answer) => answer);
        await waitForBlockedQuery();
        await bookingRepository.insertBooking(
          tx,
          {
            userId: rahim.id,
            tripId: coach.tripId,
            classCode: 'SHOVAN',
            isExtra: true,
            fromStopIndex: 0,
            toStopIndex: 1,
            arrivalAt: new Date(`${TOMORROW}T15:00:00Z`),
            status: 'HELD',
            purchaseDate: date('2026-12-14'),
            usesQuota: false,
            createdAt: NOON,
            expiresAt: new Date(NOON.getTime() + 8 * MINUTE),
          },
          [
            {
              coachId: coach.id,
              seatNumber: 1,
              basePaisa: 45_900,
              serviceChargePaisa: 2_000,
            },
          ],
          [0],
        );
      });

      expect((await removing).body).toMatchObject({
        removedCoaches: 1,
        keptCoaches: 1,
      });
      expect(await readNames(703, TOMORROW)).toEqual(['XTRA-KA']);
    });

    it('money that comes after the removal goes back', async () => {
      const [coach] = await readExtraCoaches(703, TOMORROW);
      const { id } = await holdIn(rahim, coach, [1]);
      const { body } = await call('post', `/bookings/${id}/payments`, rahim)
        .set('Idempotency-Key', randomUUID())
        .send({ provider: 'TEST' });
      const tranId = body.paymentUrl.split('/').at(-1);
      // Paid in time, but we hear about it only after the end.
      currentTime = new Date(NOON.getTime() + 8.5 * MINUTE);
      await request(app)
        .post(`/api/test-gateway/payments/${tranId}`)
        .send({ action: 'PAY_SLOWLY' });
      currentTime = new Date(NOON.getTime() + 11 * MINUTE);
      expect((await remove(plan.id)).body.keptCoaches).toBe(0);

      await services.paymentService.settle(tranId);

      expect(await prisma.refund.findMany()).toMatchObject([
        { reason: 'LATE_PAYMENT_NO_SEAT', amountPaisa: XTRA_PRICE },
      ]);
      expect(await prisma.seatReservation.count()).toBe(0);
    });
  });

  it('the organizer cancels a train, and an XTRA passenger gets 100% back (R22.11)', async () => {
    await addPlan();
    const [coach] = await readExtraCoaches(703, TOMORROW);
    const { id } = await holdIn(rahim, coach, [1]);
    const { body } = await call('post', `/bookings/${id}/payments`, rahim)
      .set('Idempotency-Key', randomUUID())
      .send({ provider: 'TEST' });
    await request(app)
      .post(`/api/test-gateway/payments/${body.paymentUrl.split('/').at(-1)}`)
      .send({ action: 'PAY' });

    const found = await call(
      'get',
      `/organizer/trips?date=${TOMORROW}&train=703`,
    );
    expect(found.body.trip.paidSeats).toBe(1);
    const { status } = await call(
      'post',
      `/organizer/trips/${coach.tripId}/cancel`,
    ).send({ reason: 'Flood near Feni' });

    expect(status).toBe(200);
    expect(await prisma.refund.findMany()).toMatchObject([
      { reason: 'CANCELLED_BY_RAILWAY', amountPaisa: XTRA_PRICE },
    ]);
  });
});
