const { randomUUID } = require('node:crypto');
const { setTimeout } = require('node:timers/promises');

const request = require('supertest');

const holidayTrainRepository = require('../../src/repositories/holidayTrain.repository');
const { generateTrips } = require('../../src/services/tripGeneration.service');
const {
  IN_SIX_DAYS,
  NOON,
  TOMORROW,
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
const PATH = '/organizer/holiday-trains';
/** 283 km x 1.35 + 20% = 458.46 -> 459, + 20 service charge (BR-24, BR-43). */
const PRICE = 47_900;
const date = (text) => new Date(`${text}T00:00:00Z`);

/** Train 703, but already at 08:00, with 2 + 1 coaches. */
const INPUT = {
  copyFrom: 703,
  nameEn: 'Eid Special',
  nameBn: 'ঈদ স্পেশাল',
  startTime: '08:00',
  stations: ['CGP', 'FNN', 'DAC'],
  coaches: { SHOVAN: 2, SNIGDHA: 1, AC_B: 0 },
  firstDate: TOMORROW,
  lastDate: TOMORROW,
};

describe('holiday trains (R2.3, R22.10, BR-40)', () => {
  let prisma;
  let app;
  let services;
  let currentTime;
  let organizer;
  let rahim;
  let karim;

  const call = (method, path, user = organizer) => {
    const sent = request(app)[method](`/api${path}`);
    return user
      ? sent.set('Authorization', bearer(user.id, currentTime))
      : sent;
  };
  const add = (change, user) =>
    call('post', PATH, user).send({ ...INPUT, ...change });
  /** Creates a holiday train and returns its number. */
  async function addTrain(change) {
    const { status, body } = await add(change);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.number;
  }
  const remove = (number) => call('delete', `${PATH}/${number}`);
  const list = async () => (await call('get', PATH)).body.trains;

  /** The days on which a train runs, with their coaches. */
  const readTrips = (number) =>
    prisma.trip.findMany({
      where: { train: { number }, removedAt: null },
      orderBy: { serviceDate: 'asc' },
      include: { coaches: { orderBy: { position: 'asc' } } },
    });
  const readDays = async (number) =>
    (await readTrips(number)).map(({ serviceDate }) =>
      serviceDate.toISOString().slice(0, 10),
    );

  const search = async (number, day = TOMORROW) =>
    (
      await call('get', `/trips?from=CGP&to=DAC&date=${day}`, rahim)
    ).body.trips.find(({ train }) => train.number === number);
  const hold = (user, trip, numbers = [1], change = {}) =>
    call('post', '/bookings', user).send({
      tripId: trip.id,
      from: 'CGP',
      to: 'DAC',
      class: 'SHOVAN',
      seats: numbers.map((seatNumber) => ({
        coachId: trip.coaches[0].id,
        seatNumber,
      })),
      ...change,
    });
  async function holdIn(user, trip, numbers) {
    const { status, body } = await hold(user, trip, numbers);
    expect({ status, error: body.error }).toEqual({ status: 201 });
    return body.booking;
  }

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
  });

  beforeEach(async () => {
    currentTime = NOON;
    ({ app, services } = createTestApp({ prisma, now: () => currentTime }));
    await clearBookings(prisma);
    await prisma.trip.deleteMany({ where: { train: { isSpecial: true } } });
    await prisma.train.deleteMany({ where: { isSpecial: true } });
  });

  afterAll(async () => {
    await clearReferenceData(prisma);
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  describe('who may do it', () => {
    const asStaff = (role) =>
      insertUser(prisma, { ...PEOPLE.RAHIM, role }).then(({ id }) => id);

    it.each(['COUNTER_STAFF', 'TTE'])('a %s gets 403', async (role) => {
      const id = await asStaff(role);

      const { status } = await add({}, { id });

      await prisma.user.delete({ where: { id } });
      expect(status).toBe(403);
      expect(await prisma.holidayTrain.count()).toBe(0);
    });

    it('a passenger gets 403, and a guest 401', async () => {
      for (const [user, expected] of [
        [rahim, 403],
        [null, 401],
      ]) {
        expect((await call('get', PATH, user)).status).toBe(expected);
        expect((await add({}, user)).status).toBe(expected);
        expect((await call('delete', `${PATH}/901`, user)).status).toBe(
          expected,
        );
      }
    });
  });

  describe('the new timetable, before anything is saved', () => {
    const preview = (change) =>
      call('get', `${PATH}/preview`).query({
        copyFrom: 703,
        startTime: '22:00',
        stations: 'CGP,FNN,DAC',
        ...change,
      });

    it('shows the new times, and that it is a night train now', async () => {
      const { status, body } = await preview();

      expect(status).toBe(200);
      expect(body.isNight).toBe(true);
      expect(
        body.stops.map(({ code, arrival, departure, km }) => [
          code,
          arrival,
          departure,
          km,
        ]),
      ).toEqual([
        ['CGP', null, '22:00', 0],
        ['FNN', '23:20', '23:22', 75],
        ['DAC', '03:45+1', null, 283],
      ]);
      expect(await prisma.holidayTrain.count()).toBe(0);
    });

    it.each([
      ['copyFrom', { copyFrom: 999 }],
      ['stations', { stations: 'CGP' }],
      ['stations', { stations: 'CGP,CGP' }],
      ['stations', { stations: 'CGP,KHUL' }],
      ['startTime', { startTime: '24:00' }],
    ])('refuses a wrong %s', async (field, change) => {
      const { status, body } = await preview(change);

      expect(status).toBe(400);
      expect(Object.keys(body.error.details)).toEqual([field]);
    });
  });

  describe('creating', () => {
    it('saves the train with its stops, days and coaches', async () => {
      const { status, body } = await add({ lastDate: '2026-12-16' });

      expect(status).toBe(201);
      expect(body).toEqual({
        number: 901,
        trains: [
          {
            number: 901,
            nameEn: 'Eid Special',
            from: 'Chattogram',
            to: 'Dhaka',
            startTime: '08:00',
            firstDate: TOMORROW,
            lastDate: '2026-12-16',
            isRemoved: false,
            coaches: [
              { class: 'SNIGDHA', count: 1 },
              { class: 'SHOVAN', count: 2 },
            ],
            busyDates: [],
          },
        ],
      });
      const trips = await readTrips(901);
      expect(trips).toHaveLength(2);
      expect(trips[0]).toMatchObject({
        specialOccasion: true,
        // 08:00 in Dhaka
        departureAt: new Date('2026-12-15T02:00:00Z'),
        coaches: [
          { code: 'KA', classCode: 'SHOVAN' },
          { code: 'KHA', classCode: 'SHOVAN' },
          { code: 'GA', classCode: 'SNIGDHA' },
        ],
      });
    });

    it('also runs on the off day of the copied train', async () => {
      // 701 does not run on Mondays, and 21 December is a Monday.
      await addTrain({
        copyFrom: 701,
        stations: ['CGP', 'DAC'],
        firstDate: IN_SIX_DAYS,
        lastDate: '2026-12-22',
      });

      expect(await readDays(901)).toEqual([
        IN_SIX_DAYS,
        '2026-12-21',
        '2026-12-22',
      ]);
    });

    it.each([
      ['copyFrom', 'an unknown train', { copyFrom: 700 }],
      ['stations', 'one station', { stations: ['CGP'] }],
      ['stations', 'a station twice', { stations: ['CGP', 'CGP'] }],
      ['stations', 'a wrong station', { stations: ['CGP', 'KHUL'] }],
      ['startTime', 'a wrong time', { startTime: '8:00' }],
      ['nameEn', 'a Bangla name', { nameEn: 'ঈদ স্পেশাল' }],
      ['nameBn', 'an English name', { nameBn: 'Eid Special' }],
      ['coaches', 'no coach', { coaches: { SHOVAN: 0 } }],
      ['coaches', '22 coaches', { coaches: { SHOVAN: 20, SNIGDHA: 2 } }],
      ['coaches', 'berths by day', { coaches: { SHOVAN: 1, AC_B: 1 } }],
      ['firstDate', 'yesterday', { firstDate: '2026-12-13' }],
      ['lastDate', 'the wrong order', { lastDate: '2026-12-14' }],
      ['lastDate', '31 days', { lastDate: '2027-01-14' }],
    ])('refuses a wrong %s: %s', async (field, _, change) => {
      const { status, body } = await add(change);

      expect(status).toBe(400);
      expect(Object.keys(body.error.details)).toEqual([field]);
      expect(await prisma.train.count({ where: { isSpecial: true } })).toBe(0);
    });

    it('allows 30 days, 21 coaches, and berths at night', async () => {
      await addTrain({
        startTime: '22:00',
        coaches: { SHOVAN: 19, AC_B: 1, F_BERTH: 1 },
        lastDate: '2027-01-13',
      });

      const [trip] = await readTrips(901);
      expect(trip.coaches).toHaveLength(21);
      expect(new Set(trip.coaches.map(({ code }) => code)).size).toBe(21);
    });

    it('is too late when the start time of the first day is over', async () => {
      const today = { firstDate: '2026-12-14', lastDate: '2026-12-14' };

      // It is 12:00 now.
      const { status, body } = await add({ ...today, startTime: '12:00' });
      expect({ status, code: body.error.code }).toEqual({
        status: 409,
        code: 'TRIP_HAS_LEFT',
      });
      await addTrain({ ...today, startTime: '12:01' });
    });

    it('cannot copy a holiday train', async () => {
      await addTrain();

      expect((await add({ copyFrom: 901 })).body.error.details).toEqual({
        copyFrom: 'is not a normal train',
      });
    });

    it('gives two organizers two numbers at the same moment', async () => {
      const answers = await Promise.all([add(), add(), add()]);

      expect(answers.map(({ status }) => status)).toEqual([201, 201, 201]);
      expect(answers.map(({ body }) => body.number).sort()).toEqual([
        901, 902, 903,
      ]);
    });

    it('never uses a number again, and says when none is left', async () => {
      await addTrain();
      await remove(901);
      expect(await addTrain()).toBe(902);

      await prisma.train.update({
        where: { number: 902 },
        data: { number: 999 },
      });
      const { status, body } = await add();
      expect({ status, code: body.error.code }).toEqual({
        status: 409,
        code: 'NO_HOLIDAY_NUMBER',
      });
    });

    it('gets no XTRA coaches', async () => {
      await addTrain();

      const { status, body } = await call(
        'post',
        '/organizer/extra-coaches',
      ).send({
        trainNumber: 901,
        class: 'SHOVAN',
        coachCount: 1,
        firstDate: TOMORROW,
        lastDate: TOMORROW,
      });

      expect(status).toBe(400);
      expect(body.error.details.trainNumber).toMatch(/holiday train/);
    });
  });

  describe('days that are not on sale yet', () => {
    const PERIOD = { firstDate: '2026-12-24', lastDate: '2026-12-27' };

    it('come later from the job, and stop after the period', async () => {
      await addTrain(PERIOD);
      // Trips exist until 25 December.
      expect(await readDays(901)).toEqual(['2026-12-24', '2026-12-25']);

      await generateTrips(prisma, new Date(NOON.getTime() + 5 * DAY));

      expect(await readDays(901)).toEqual([
        '2026-12-24',
        '2026-12-25',
        '2026-12-26',
        '2026-12-27',
      ]);
      const last = (await readTrips(901)).at(-1);
      expect(last.specialOccasion).toBe(true);
      expect(last.coaches).toHaveLength(3);
      // Only for the other tests.
      await prisma.trip.deleteMany({
        where: { serviceDate: { gt: date('2026-12-25') } },
      });
    });

    it('do not come after the train was removed', async () => {
      await addTrain(PERIOD);
      await remove(901);

      await generateTrips(prisma, new Date(NOON.getTime() + DAY));

      expect(await readDays(901)).toEqual([]);
      await prisma.trip.deleteMany({
        where: { serviceDate: { gt: date('2026-12-25') } },
      });
    });

    it('the removal waits for the job, and then also removes its new days', async () => {
      await addTrain(PERIOD);
      const { id } = await prisma.train.findUnique({ where: { number: 901 } });
      let removing;

      // The job is in the middle of its work for 26 December.
      await prisma.$transaction(
        async (tx) => {
          await holidayTrainRepository.lockRunningOn(tx, date('2026-12-26'));
          removing = remove(901).then((answer) => answer);
          await waitForBlockedQuery();
          await tx.trip.create({
            data: {
              trainId: id,
              serviceDate: date('2026-12-26'),
              departureAt: new Date('2026-12-26T02:00:00Z'),
              specialOccasion: true,
            },
          });
        },
        { timeout: 20_000 },
      );

      expect((await removing).body).toMatchObject({
        removedDays: 3,
        keptDays: 0,
      });
      expect(await readDays(901)).toEqual([]);
    });
  });

  describe('buying', () => {
    it('is in the search with the higher price, as a holiday train', async () => {
      await addTrain();

      const trip = await search(901);
      expect(trip).toMatchObject({
        isHoliday: true,
        train: { nameEn: 'Eid Special', rating: null },
        departureAt: '2026-12-15T02:00:00.000Z',
        arrivalAt: '2026-12-15T07:45:00.000Z',
      });
      expect(trip.classes).toContainEqual({
        code: 'SHOVAN',
        isExtra: false,
        freeSeats: 112,
        farePaisa: PRICE,
      });
      expect((await search(703)).isHoliday).toBe(false);
    });

    it('the seat page says the same price, and that it is not refundable', async () => {
      await addTrain();
      const [trip] = await readTrips(901);

      const { body } = await call(
        'get',
        `/trips/${trip.id}/seat-map?from=CGP&to=DAC&class=SHOVAN`,
        rahim,
      );

      expect(body.seatMap.isRefundable).toBe(false);
      expect(
        body.seatMap.classes.find(({ code }) => code === 'SHOVAN').farePaisa,
      ).toBe(PRICE);
    });

    it('costs the higher price, and cannot be cancelled', async () => {
      await addTrain({ firstDate: IN_SIX_DAYS, lastDate: IN_SIX_DAYS });
      const [trip] = await readTrips(901);

      const booking = await holdIn(rahim, trip, [1, 2]);
      expect(booking).toMatchObject({
        totalPaisa: 2 * PRICE,
        isRefundable: false,
      });
      await markAsPaid(prisma, booking.id);

      const { status, body } = await call(
        'post',
        `/bookings/${booking.id}/cancel/code`,
        rahim,
      );
      expect(status).toBe(409);
      expect(body.error.code).toBe('NO_REFUNDS');
    });
  });

  describe('train information (R20)', () => {
    const readTrain = () => call('get', '/trains/901', null);
    const readNumbers = async () =>
      (await call('get', '/trains', null)).body.trains.map(
        ({ number }) => number,
      );

    it('shows it with its period until the last day, and then not any more', async () => {
      expect((await readTrain()).status).toBe(404);
      expect(await readNumbers()).not.toContain(901);
      await addTrain();

      const { body } = await readTrain();
      expect(body.train).toMatchObject({
        number: 901,
        nameBn: 'ঈদ স্পেশাল',
        offDay: null,
        holiday: { firstDate: TOMORROW, lastDate: TOMORROW },
      });
      expect(body.train.stops.map(({ code }) => code)).toEqual([
        'CGP',
        'FNN',
        'DAC',
      ]);
      expect((await readNumbers()).at(-1)).toBe(901);

      // 23:59 on the last day, and one minute later.
      currentTime = new Date('2026-12-15T17:59:00Z');
      expect((await readTrain()).status).toBe(200);
      currentTime = new Date('2026-12-15T18:00:00Z');
      expect((await readTrain()).status).toBe(404);
      expect(await readNumbers()).not.toContain(901);
      expect(await list()).toEqual([]);
    });

    it('a normal train has no period', async () => {
      const { body } = await call('get', '/trains/703', null);

      expect(body.train.holiday).toBeNull();
    });
  });

  describe('removing', () => {
    const TWO_DAYS = { firstDate: TOMORROW, lastDate: '2026-12-16' };

    it('takes away all days when nobody has a seat', async () => {
      await addTrain(TWO_DAYS);
      const [trip] = await readTrips(901);

      const { status, body } = await remove(901);

      expect(status).toBe(200);
      expect(body).toEqual({ removedDays: 2, keptDays: 0, trains: [] });
      expect(await search(901)).toBeUndefined();
      expect((await call('get', '/trains/901', null)).status).toBe(404);
      expect((await hold(rahim, trip)).status).toBe(404);
      const found = await call(
        'get',
        `/organizer/trips?date=${TOMORROW}&train=901`,
      );
      expect(found.status).toBe(404);
    });

    it('keeps a day with passengers, until the organizer cancels it', async () => {
      await addTrain(TWO_DAYS);
      const [trip] = await readTrips(901);
      const booking = await holdIn(rahim, trip);
      const { paymentUrl } = (
        await call('post', `/bookings/${booking.id}/payments`, rahim)
          .set('Idempotency-Key', randomUUID())
          .send({ provider: 'TEST' })
      ).body;
      await request(app)
        .post(`/api/test-gateway/payments/${paymentUrl.split('/').at(-1)}`)
        .send({ action: 'PAY' });

      const { body } = await remove(901);
      expect(body).toMatchObject({
        removedDays: 1,
        keptDays: 1,
        trains: [{ isRemoved: true, busyDates: [TOMORROW] }],
      });
      expect(await readDays(901)).toEqual([TOMORROW]);

      const cancelled = await call(
        'post',
        `/organizer/trips/${trip.id}/cancel`,
      ).send({ reason: 'Engine problem' });
      expect(cancelled.status).toBe(200);
      const [refund] = await prisma.refund.findMany();
      expect(refund).toMatchObject({
        reason: 'CANCELLED_BY_RAILWAY',
        amountPaisa: PRICE,
      });
      expect(await list()).toEqual([]);
    });

    it('a hold that is over does not stop it', async () => {
      await addTrain();
      const [trip] = await readTrips(901);
      await holdIn(rahim, trip);
      expect((await remove(901)).body.keptDays).toBe(1);

      currentTime = new Date(NOON.getTime() + 9 * MINUTE);

      // The second click removes what is empty now.
      expect((await remove(901)).body).toMatchObject({
        removedDays: 1,
        keptDays: 0,
      });
    });

    it('never changes a normal train, or one that does not exist', async () => {
      expect((await remove(703)).status).toBe(404);
      expect((await remove(901)).status).toBe(404);
      expect((await remove('abc')).status).toBe(400);
      expect(
        await prisma.trip.count({ where: { removedAt: { not: null } } }),
      ).toBe(0);
    });

    it('waits for a buyer, and then keeps the day', async () => {
      await addTrain();
      const [trip] = await readTrips(901);
      const booking = await holdIn(karim, trip);
      const seat = await prisma.bookingSeat.findFirst({
        where: { bookingId: booking.id },
      });
      const { segmentIndex, ...reservation } =
        await prisma.seatReservation.findFirst({
          where: { bookingSeatId: seat.id },
        });
      await prisma.seatReservation.deleteMany();
      let removing;

      // A buyer has the lock of the trip, and has not saved the seat yet.
      await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${trip.id} FOR SHARE`;
          removing = remove(901).then((answer) => answer);
          await waitForBlockedQuery();
          await tx.seatReservation.create({
            data: { ...reservation, segmentIndex },
          });
        },
        { timeout: 20_000 },
      );

      expect((await removing).body).toMatchObject({
        removedDays: 0,
        keptDays: 1,
      });
    });

    it('a buyer who waits for the removal gets no seat', async () => {
      await addTrain();
      const [trip] = await readTrips(901);
      let buying;

      await prisma.$transaction(
        async (tx) => {
          const ids = await holidayTrainRepository.lockTrips(
            tx,
            trip.trainId,
            NOON,
          );
          buying = hold(rahim, trip).then((answer) => answer);
          await waitForBlockedQuery();
          await holidayTrainRepository.removeEmptyTrips(tx, ids, NOON);
        },
        { timeout: 20_000 },
      );

      const { status, body } = await buying;
      expect({ status, code: body.error.code }).toEqual({
        status: 409,
        code: 'TRIP_REMOVED',
      });
      expect(await prisma.seatReservation.count()).toBe(0);
    });

    it('money that comes after the removal goes back', async () => {
      await addTrain();
      const [trip] = await readTrips(901);
      const booking = await holdIn(rahim, trip);
      const { body } = await call(
        'post',
        `/bookings/${booking.id}/payments`,
        rahim,
      )
        .set('Idempotency-Key', randomUUID())
        .send({ provider: 'TEST' });
      const tranId = body.paymentUrl.split('/').at(-1);
      // Paid in time, but we hear about it only after the end.
      currentTime = new Date(NOON.getTime() + 8.5 * MINUTE);
      await request(app)
        .post(`/api/test-gateway/payments/${tranId}`)
        .send({ action: 'PAY_SLOWLY' });
      currentTime = new Date(NOON.getTime() + 11 * MINUTE);
      expect((await remove(901)).body.keptDays).toBe(0);

      await services.paymentService.settle(tranId);

      expect(await prisma.refund.findMany()).toMatchObject([
        { reason: 'LATE_PAYMENT_NO_SEAT', amountPaisa: PRICE },
      ]);
      expect(await prisma.seatReservation.count()).toBe(0);
    });
  });

  it('the database refuses a wrong number, and the removal of a normal day', async () => {
    const change = (number, data) =>
      prisma.train.update({ where: { number }, data });

    await expect(change(703, { isSpecial: true })).rejects.toThrow();
    await expect(change(703, { number: 901 })).rejects.toThrow();
    await expect(
      prisma.trip.updateMany({ data: { removedAt: NOON } }),
    ).rejects.toThrow();
  });
});
